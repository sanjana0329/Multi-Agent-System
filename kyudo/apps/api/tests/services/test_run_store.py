"""One set of rules for every run store: the memory store (always) and Postgres
(with KYUDO_INTEGRATION=1, `make integration`). So the fake used in the other tests
cannot drift away from the real store."""

from collections.abc import AsyncIterator

import pytest
from sqlalchemy import delete

from kyudo_api.config import Settings
from kyudo_api.contracts import Decision, Plan, PlanTask, RunEvent
from kyudo_api.db.models import Run
from kyudo_api.db.run_store import SqlRunStore
from kyudo_api.db.seed import seed
from kyudo_api.db.session import make_engine, make_sessionmaker
from kyudo_api.services.runs import RunStore, UnknownGroupError
from tests.graph.fakes import MONDAY_MORNING
from tests.services.fakes import MemoryRunStore
from tests.services.test_runs import draft

GOAL = "Store test: prepare the group meeting"  # Postgres rows with it are removed after each test


@pytest.fixture(params=["memory", pytest.param("postgres", marks=pytest.mark.integration)])
async def store(request: pytest.FixtureRequest) -> AsyncIterator[RunStore]:
    if request.param == "memory":
        yield MemoryRunStore()
        return
    settings = Settings(_env_file=None)  # DATABASE_URL comes from `make integration`
    engine = make_engine(settings.database_url)
    sessions = make_sessionmaker(engine)
    async with sessions() as session:
        await seed(session, settings, None)  # the demo group the runs belong to
    yield SqlRunStore(sessions)
    async with sessions() as session:  # events, drafts and decisions go with their run
        await session.execute(delete(Run).where(Run.goal == GOAL))
        await session.commit()
    await engine.dispose()


def event(run_id: str, message: str) -> RunEvent:
    return RunEvent(
        run_id=run_id,
        agent="research",
        status="working",
        message=message,
        finding_count=0,
        at=MONDAY_MORNING,
    )


async def test_a_new_run_is_queued_in_its_group(store: RunStore) -> None:
    run = await store.create(GOAL, "vsr-demo")

    record = await store.get(run.id)
    assert record is not None
    assert (record.summary, record.group_slug, record.plan) == (run, "vsr-demo", None)
    assert run.status == "queued" and run.id.startswith("run-")
    with pytest.raises(UnknownGroupError):
        await store.create(GOAL, "no-such-group")


async def test_only_queued_and_running_runs_count_as_active(store: RunStore) -> None:
    before = await store.count_active()
    await store.create(GOAL, "vsr-demo")
    running = await store.create(GOAL, "vsr-demo")
    waiting = await store.create(GOAL, "vsr-demo")
    await store.set_status(running.id, "running")
    await store.set_status(waiting.id, "awaiting_approval")

    assert await store.count_active() == before + 2


async def test_recent_lists_the_newest_run_first(store: RunStore) -> None:
    first = await store.create(GOAL, "vsr-demo")
    second = await store.create(GOAL, "vsr-demo")

    assert [run.id for run in await store.recent("vsr-demo", 2)] == [second.id, first.id]
    assert await store.recent("no-such-group", 2) == []


async def test_status_error_and_plan_are_kept(store: RunStore) -> None:
    run = await store.create(GOAL, "vsr-demo")
    plan = Plan(
        goal=GOAL,
        tasks=[PlanTask(agent="meeting", instruction="Write the agenda")],
        created_at=MONDAY_MORNING,
    )

    await store.save_plan(run.id, plan)
    await store.set_status(run.id, "failed", error="Kyudo stopped this run.")

    record = await store.get(run.id)
    assert record is not None
    assert (record.summary.status, record.error, record.plan) == (
        "failed",
        "Kyudo stopped this run.",
        plan,
    )


async def test_a_saved_draft_can_be_read_back_and_saved_again(store: RunStore) -> None:
    run = await store.create(GOAL, "vsr-demo")
    assert await store.checked_draft(run.id) is None

    await store.save_draft(run.id, draft(run.id), draft(run.id))
    await store.save_draft(run.id, draft(run.id), draft(run.id))

    assert await store.checked_draft(run.id) == draft(run.id)


async def test_decisions_are_stored_only_once_and_only_while_the_run_waits(store: RunStore) -> None:
    run = await store.create(GOAL, "vsr-demo")
    decisions = [
        Decision(id="e1", decision="edit", text="Hi Jonas, please fix #14 by Friday."),
        Decision(id="e2", decision="reject"),
    ]
    assert await store.decide(run.id, decisions) is False  # still queued
    await store.set_status(run.id, "awaiting_approval")

    assert await store.decide(run.id, decisions) is True
    assert await store.decide(run.id, [Decision(id="a1", decision="approve")]) is False

    record = await store.get(run.id)
    assert record is not None and record.summary.status == "running"
    assert await store.decisions(run.id) == decisions
    await store.mark_sent(run.id, ["e1"])
    await store.mark_sent(run.id, ["e1"])  # a retried job changes nothing


async def test_events_get_growing_numbers_and_can_be_read_after_one(store: RunStore) -> None:
    run = await store.create(GOAL, "vsr-demo")
    numbers = [await store.add_event(event(run.id, text)) for text in ("one", "two", "three")]

    assert numbers == sorted(numbers) and len(set(numbers)) == 3
    after_first = await store.events_after(run.id, numbers[0])
    assert [(seq, e.message) for seq, e in after_first] == [
        (numbers[1], "two"),
        (numbers[2], "three"),
    ]
    assert [e.at for _, e in after_first] == [MONDAY_MORNING, MONDAY_MORNING]


async def test_an_event_keeps_its_link_to_what_it_did(store: RunStore) -> None:
    run = await store.create(GOAL, "vsr-demo")
    issue_url = "https://gitlab.example.org/vsr-demo/kyudo-demo/-/issues/31"
    linked = event(run.id, "Project created GitLab issue #31").model_copy(
        update={"link": issue_url}
    )
    await store.add_event(linked)
    await store.add_event(event(run.id, "Research found 2 new papers"))

    assert [e.link for _, e in await store.events_after(run.id, 0)] == [issue_url, None]


async def test_the_audit_log_takes_ids_and_counts(store: RunStore) -> None:
    run = await store.create(GOAL, "vsr-demo")

    await store.audit("decisions", run.id, {"approved": ["e1"], "rejected": [], "edited": []})
