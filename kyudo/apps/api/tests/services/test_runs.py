"""Starting runs and deciding on drafts: the rules, without a database."""

import pytest

from kyudo_api.contracts import AgendaItem, Decision, Draft, EmailDraft, IssueDraft
from kyudo_api.services.runs import (
    ALREADY_DECIDED,
    RunError,
    run_detail,
    start_run,
    submit_decisions,
    waiting_draft,
)
from tests.services.fakes import MemoryQueue, MemoryRunStore

GOAL = "Prepare Thursday's group meeting"


def draft(run_id: str) -> Draft:
    return Draft(
        run_id=run_id,
        agenda=[
            AgendaItem(id="a1", text="#14 Fix SSE reconnect", fact_ids=["14"], kind="deadline")
        ],
        emails=[
            EmailDraft(
                id=e, to=["jonas.becker@example.org"], subject="SSE", body="Hi", fact_ids=["14"]
            )
            for e in ("e1", "e2")
        ],
        removed=[],
        issues=[
            IssueDraft(
                id="i1",
                title="Send the abstract draft to Clara Weber",
                description="Open action item from the meeting on Thu 10 Dec.",
                fact_ids=["minutes-action-2"],
            )
        ],
    )


async def started(store: MemoryRunStore, queue: MemoryQueue) -> str:
    run = await start_run(store, queue, GOAL, group_slug="vsr-demo", max_active=2)
    return run.id


async def waiting(store: MemoryRunStore, queue: MemoryQueue) -> str:
    run_id = await started(store, queue)
    await store.save_draft(run_id, draft(run_id), draft(run_id))
    await store.set_status(run_id, "awaiting_approval")
    return run_id


def error_of(exc: pytest.ExceptionInfo[RunError]) -> tuple[int, str]:
    return exc.value.status, exc.value.message


async def test_a_new_run_is_queued_for_the_worker_with_a_tidy_goal() -> None:
    store, queue = MemoryRunStore(), MemoryQueue()

    messy = "  Prepare   Thursday's group meeting\n"
    run = await start_run(store, queue, messy, group_slug="vsr-demo", max_active=2)

    assert run.goal == GOAL and run.status == "queued"
    assert queue.jobs == [("start_run", run.id)]
    assert store.audit_log == [("run_started", run.id, {})]


@pytest.mark.parametrize("goal", ["", "  hi ", "x" * 501])
async def test_a_goal_that_is_empty_or_too_long_is_refused(goal: str) -> None:
    store, queue = MemoryRunStore(), MemoryQueue()

    with pytest.raises(RunError) as exc:
        await start_run(store, queue, goal, group_slug="vsr-demo", max_active=2)

    assert error_of(exc) == (422, "Please describe the goal in 3 to 500 characters.")
    assert queue.jobs == []


async def test_a_third_run_waits_while_two_are_working() -> None:
    store, queue = MemoryRunStore(), MemoryQueue()
    await started(store, queue)
    await started(store, queue)

    with pytest.raises(RunError) as exc:
        await started(store, queue)

    busy = "Kyudo is already working on 2 runs. Please try again in a minute."
    assert error_of(exc) == (429, busy)


async def test_without_the_demo_group_kyudo_says_it_is_not_set_up() -> None:
    with pytest.raises(RunError) as exc:
        await started(MemoryRunStore(groups=()), MemoryQueue())

    assert error_of(exc) == (503, "Kyudo is not set up yet: the demo group is missing.")


async def test_an_unknown_run_is_not_found() -> None:
    with pytest.raises(RunError) as exc:
        await run_detail(MemoryRunStore(), "run-000000000000", group_slug="vsr-demo")

    assert error_of(exc) == (404, "There is no run with this id.")


async def test_a_run_of_another_group_looks_like_no_run_at_all() -> None:
    store, queue = MemoryRunStore(groups=("vsr-demo", "other-group")), MemoryQueue()
    run = await start_run(store, queue, GOAL, group_slug="other-group", max_active=2)
    await store.save_draft(run.id, draft(run.id), draft(run.id))
    await store.set_status(run.id, "awaiting_approval")
    approve = [Decision(id="e1", decision="approve")]

    for attempt in (
        run_detail(store, run.id, group_slug="vsr-demo"),
        waiting_draft(store, run.id, group_slug="vsr-demo"),
        submit_decisions(store, queue, run.id, approve, group_slug="vsr-demo"),
    ):
        with pytest.raises(RunError) as exc:
            await attempt
        assert error_of(exc) == (404, "There is no run with this id.")
    assert await store.decisions(run.id) == []


async def test_the_draft_is_not_ready_while_the_run_works_and_ready_once_it_waits() -> None:
    store, queue = MemoryRunStore(), MemoryQueue()
    run_id = await started(store, queue)

    with pytest.raises(RunError) as exc:
        await waiting_draft(store, run_id, group_slug="vsr-demo")
    assert error_of(exc) == (409, "The draft is not ready yet: Kyudo is still working on this run.")

    await store.save_draft(run_id, draft(run_id), draft(run_id))
    assert (await waiting_draft(store, run_id, group_slug="vsr-demo")).emails[0].id == "e1"


async def test_decisions_are_stored_once_and_the_worker_resumes_the_run() -> None:
    store, queue = MemoryRunStore(), MemoryQueue()
    run_id = await waiting(store, queue)
    decisions = [
        Decision(id="e1", decision="edit", text="Hi Jonas, please fix #14 by Friday."),
        Decision(id="e2", decision="reject"),
    ]

    result = await submit_decisions(store, queue, run_id, decisions, group_slug="vsr-demo")

    assert (result.approved, result.rejected) == (["e1"], ["e2"])
    assert store.runs[run_id].summary.status == "running"
    assert ("resume_run", run_id) in queue.jobs
    action, _, details = store.audit_log[-1]
    assert action == "decisions"
    assert details == {"approved": ["e1"], "rejected": ["e2"], "edited": ["e1"]}
    assert "Jonas" not in str(store.audit_log)  # the audit log keeps ids, never texts


async def test_an_issue_can_be_approved_or_edited_like_an_email() -> None:
    store, queue = MemoryRunStore(), MemoryQueue()
    run_id = await waiting(store, queue)
    decisions = [Decision(id="i1", decision="edit", text="Send it to Clara by Wednesday.")]

    result = await submit_decisions(store, queue, run_id, decisions, group_slug="vsr-demo")

    assert result.approved == ["i1"]


async def test_a_second_submission_changes_nothing() -> None:
    store, queue = MemoryRunStore(), MemoryQueue()
    run_id = await waiting(store, queue)
    await submit_decisions(
        store, queue, run_id, [Decision(id="e1", decision="approve")], group_slug="vsr-demo"
    )

    with pytest.raises(RunError) as exc:
        await submit_decisions(
            store, queue, run_id, [Decision(id="e2", decision="approve")], group_slug="vsr-demo"
        )

    assert error_of(exc) == (409, ALREADY_DECIDED)
    assert store.decided[run_id] == [Decision(id="e1", decision="approve")]


async def test_a_run_that_is_still_working_takes_no_decisions() -> None:
    store, queue = MemoryRunStore(), MemoryQueue()
    run_id = await started(store, queue)

    with pytest.raises(RunError) as exc:
        await submit_decisions(
            store, queue, run_id, [Decision(id="e1", decision="approve")], group_slug="vsr-demo"
        )

    assert error_of(exc) == (409, "This run is not waiting for a decision.")


@pytest.mark.parametrize(
    ("decisions", "message"),
    [
        ([], "Choose approve, edit or reject for at least one item."),
        ([Decision(id="e9", decision="approve")], "There is no item e9 in this draft."),
        ([Decision(id="e1", decision="edit", text="  ")], "The edited text for e1 is empty."),
        (
            [Decision(id="e1", decision="approve"), Decision(id="e1", decision="reject")],
            "Each item can be decided only once.",
        ),
    ],
)
async def test_unusable_decisions_are_refused_and_nothing_is_stored(
    decisions: list[Decision], message: str
) -> None:
    store, queue = MemoryRunStore(), MemoryQueue()
    run_id = await waiting(store, queue)

    with pytest.raises(RunError) as exc:
        await submit_decisions(store, queue, run_id, decisions, group_slug="vsr-demo")

    assert error_of(exc) == (422, message)
    assert store.runs[run_id].summary.status == "awaiting_approval"
    assert run_id not in store.decided and ("resume_run", run_id) not in queue.jobs
