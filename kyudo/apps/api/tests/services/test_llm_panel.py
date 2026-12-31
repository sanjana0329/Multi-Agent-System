"""The "behind the scenes" panel: which agent asked the LLM, which server answered, limits."""

from datetime import UTC, datetime, timedelta

import pytest

from kyudo_api.llm.router import LlmCallRecord
from kyudo_api.services.llm_panel import VsrSetting, llm_panel
from kyudo_api.services.runs import RunError, start_run
from tests.services.fakes import MemoryLlmCallLog, MemoryQueue, MemoryRunStore

NOW = datetime(2026, 12, 14, 9, 31, tzinfo=UTC)  # 10:31 in Berlin, outside the VSR window
VSR = VsrSetting(window="21:30-23:30", exceptions="")


def call(
    run_id: str | None,
    purpose: str,
    *,
    endpoint: str = "saia",
    seconds_ago: int = 5,
    attempts: int = 1,
    preview: str | None = "Group P1-P5. Open items: ...",
) -> LlmCallRecord:
    return LlmCallRecord(
        run_id=run_id,
        purpose=purpose,
        endpoint=endpoint,
        model="qwen3.5-397b-a17b",
        ok=True,
        attempts=attempts,
        latency_ms=2140,
        error=None,
        at=NOW - timedelta(seconds=seconds_ago),
        request_preview=preview,
    )


async def a_run(store: MemoryRunStore) -> str:
    run = await start_run(
        store,
        MemoryQueue(),
        "Prepare Thursday's group meeting",
        group_slug="vsr-demo",
        max_active=2,
    )
    return run.id


async def test_the_panel_names_each_task_its_agent_and_server_oldest_first() -> None:
    store, log = MemoryRunStore(), MemoryLlmCallLog()
    run_id = await a_run(store)
    await log.record(call(run_id, "meeting_agenda", seconds_ago=20))
    await log.record(call(run_id, "coordinator_plan", seconds_ago=40))
    await log.record(call(run_id, "communication_emails", seconds_ago=5, endpoint="vsr"))
    await log.record(call("run-other", "meeting_agenda"))

    panel = await llm_panel(store, log, run_id, group_slug="vsr-demo", now=NOW, vsr=VSR)

    assert [(c.task, c.agent, c.endpoint) for c in panel.calls] == [
        ("Planning the goal", "coordinator", "saia"),
        ("Writing the agenda", "meeting", "saia"),
        ("Drafting the e-mails", "communication", "vsr"),
    ]
    assert panel.calls[0].request_preview == "Group P1-P5. Open items: ..."


async def test_the_saia_budget_counts_every_try_in_the_last_minute_across_all_runs() -> None:
    store, log = MemoryRunStore(), MemoryLlmCallLog()
    run_id = await a_run(store)
    await log.record(call(run_id, "meeting_agenda", attempts=2))
    await log.record(call("run-other", "coordinator_plan"))
    await log.record(call(run_id, "coordinator_plan", seconds_ago=90))  # older than a minute
    await log.record(call(run_id, "communication_emails", endpoint="vsr"))  # not SAIA

    panel = await llm_panel(store, log, run_id, group_slug="vsr-demo", now=NOW, vsr=VSR)

    assert (panel.saia_used_last_minute, panel.saia_limit_per_minute) == (3, 10)


async def test_the_panel_says_whether_the_vsr_server_may_be_used_right_now() -> None:
    store, log = MemoryRunStore(), MemoryLlmCallLog()
    run_id = await a_run(store)
    evening = datetime(2026, 12, 14, 21, 45, tzinfo=UTC)  # 22:45 in Berlin
    no_vsr = VsrSetting(window="", exceptions="")

    morning = await llm_panel(store, log, run_id, group_slug="vsr-demo", now=NOW, vsr=VSR)
    night = await llm_panel(store, log, run_id, group_slug="vsr-demo", now=evening, vsr=VSR)
    unset = await llm_panel(store, log, run_id, group_slug="vsr-demo", now=NOW, vsr=no_vsr)

    assert (morning.vsr_window, morning.vsr_open_now) == ("21:30-23:30", False)
    assert night.vsr_open_now is True
    assert (unset.vsr_window, unset.vsr_open_now) == (None, False)


async def test_an_unknown_purpose_still_shows_with_a_plain_task_name() -> None:
    store, log = MemoryRunStore(), MemoryLlmCallLog()
    run_id = await a_run(store)
    await log.record(call(run_id, "research_summary"))

    panel = await llm_panel(store, log, run_id, group_slug="vsr-demo", now=NOW, vsr=VSR)

    assert [(c.task, c.agent) for c in panel.calls] == [("Research summary", None)]


async def test_a_run_of_another_group_is_not_found() -> None:
    store, log = MemoryRunStore(), MemoryLlmCallLog()
    run_id = await a_run(store)

    with pytest.raises(RunError) as exc:
        await llm_panel(store, log, run_id, group_slug="other-group", now=NOW, vsr=VSR)

    assert exc.value.status == 404
