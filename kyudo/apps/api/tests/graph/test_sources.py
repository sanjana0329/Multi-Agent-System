"""The fixture-backed sources give each collecting agent the demo week's facts."""

from datetime import UTC, date, datetime

import pytest

from kyudo_api.contracts import PlanTask
from kyudo_api.graph.sources import FixtureSources, open_action_items

MONDAY = date(2026, 12, 14)
NOW = datetime(2026, 12, 14, 8, 30, tzinfo=UTC)


def _sources() -> FixtureSources:
    return FixtureSources(now=lambda: NOW)


def _task(agent: str) -> PlanTask:
    return PlanTask.model_validate({"agent": agent, "instruction": "for the meeting"})


async def test_meeting_reads_the_three_open_action_items_from_the_last_minutes() -> None:
    items = await _sources().collect("meeting", _task("meeting"), MONDAY)

    assert [item.id for item in items] == [
        "minutes-action-1",
        "minutes-action-2",
        "minutes-action-3",
    ]
    first = items[0]
    assert first.kind == "action_item"
    assert first.title == "Jonas Becker: fix the SSE reconnect before the demo"
    assert first.people == ["P2"]
    assert first.due == date(2026, 12, 18)
    assert first.source_url == "https://files.example.org/vsr-demo/minutes/2026-12-10.md"
    assert first.source_label == "Minutes Thu 10 Dec"
    assert first.agent == "meeting"
    assert first.retrieved_at == NOW


def test_done_action_items_are_left_out_and_unknown_names_have_no_person() -> None:
    text = "## Action items\n- [x] Lena Schmidt: book the room\n- [ ] Someone Else: bring cake\n"

    items = open_action_items(text, "2026-12-10", people={"Lena Schmidt": "P4"}, now=NOW)

    assert [item.title for item in items] == ["Someone Else: bring cake"]
    assert items[0].people == []
    assert items[0].due is None


async def test_project_picks_the_open_gitlab_work_for_thursday_with_reasons() -> None:
    items = await _sources().collect("project", _task("project"), MONDAY)

    by_id = {item.id: item for item in items}
    assert by_id["gitlab-issue-14"].reason == "due Fri 18 Dec"
    assert by_id["gitlab-issue-17"].reason == "labelled for the meeting"
    assert all(item.agent == "project" for item in items)


async def test_research_finds_papers_with_arxiv_links() -> None:
    task = PlanTask(
        agent="research", instruction="new papers", parameters={"keywords": ["provenance"]}
    )

    papers = await _sources().collect("research", task, MONDAY)

    assert papers
    assert all(paper.source_url.startswith("https://arxiv.org/abs/") for paper in papers)


async def test_teaching_finds_the_exercise_sheet_due_this_week() -> None:
    deadlines = await _sources().collect("teaching", _task("teaching"), MONDAY)

    sheet = next(f for f in deadlines if f.title.startswith("Exercise sheet 7"))
    assert sheet.reason == "due Wed 16 Dec"
    assert sheet.agent == "teaching"


async def test_student_finds_open_thesis_milestones_most_urgent_first() -> None:
    milestones = await _sources().collect("student", _task("student"), MONDAY)

    assert [(f.id, f.reason) for f in milestones] == [
        ("thesis-p5-outline", "overdue by 3 days"),
        ("thesis-p3-abstract", "due Fri 18 Dec"),
    ]


async def test_an_agent_without_a_source_is_a_programming_error() -> None:
    with pytest.raises(ValueError, match="communication"):
        await _sources().collect("communication", _task("communication"), MONDAY)
