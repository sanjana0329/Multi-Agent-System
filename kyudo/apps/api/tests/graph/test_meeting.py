"""The agenda without the LLM: still short, urgent first, and without duplicates."""

from langchain_core.runnables import RunnableConfig
from langgraph.checkpoint.memory import InMemorySaver

from kyudo_api.contracts import AgendaItem
from kyudo_api.graph.build import build_graph
from kyudo_api.graph.sources import FixtureSources
from kyudo_api.graph.state import KyudoState
from tests.graph.fakes import MONDAY_MORNING, RUN_ID, make_deps

CONFIG: RunnableConfig = {"configurable": {"thread_id": RUN_ID}}
START: KyudoState = {
    "run_id": RUN_ID,
    "goal": "Prepare Thursday's group meeting",
    "group_id": "vsr-demo",
    "findings": [],
    "errors": [],
}


async def _fallback_agenda() -> list[AgendaItem]:
    deps, _ = make_deps({}, sources=FixtureSources(now=lambda: MONDAY_MORNING))
    graph = build_graph(InMemorySaver())
    await graph.ainvoke(START, CONFIG, context=deps)
    agenda: list[AgendaItem] = (await graph.aget_state(CONFIG)).values["checked_draft"].agenda
    return agenda


async def test_overdue_work_comes_first_then_the_soonest_deadline() -> None:
    agenda = await _fallback_agenda()

    assert agenda[0].fact_ids == ["thesis-p5-outline"]
    assert agenda[0].text.endswith("overdue by 3 days")
    assert agenda[1].text.endswith("due Wed 16 Dec")


async def test_the_same_task_from_minutes_and_gitlab_becomes_one_line_with_both_sources() -> None:
    agenda = await _fallback_agenda()

    sse = [item for item in agenda if "gitlab-issue-14" in item.fact_ids]
    assert len(sse) == 1
    assert sorted(sse[0].fact_ids) == ["gitlab-issue-14", "minutes-action-1"]
    assert sse[0].owner == "P2"
    assert not any("SSE" in item.text for item in agenda if item is not sse[0])


async def test_open_work_for_the_meeting_is_not_pushed_out_by_papers() -> None:
    agenda = await _fallback_agenda()

    work = [item for item in agenda if item.kind != "paper"]
    assert len(work) == len(agenda) - 2
    assert any("gitlab-issue-14" in item.fact_ids for item in work)
    assert sum(item.kind == "paper" for item in agenda) == 2
    assert agenda[-1].kind == "paper"


async def test_a_thesis_line_names_the_student_not_their_id() -> None:
    agenda = await _fallback_agenda()

    outline = next(item for item in agenda if item.fact_ids == ["thesis-p5-outline"])
    assert outline.text == "Khushal Senghani: Outline – overdue by 3 days"
    assert outline.owner == "P5"
