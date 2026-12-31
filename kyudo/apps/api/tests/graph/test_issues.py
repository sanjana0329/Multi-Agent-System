"""The Project agent proposes GitLab issues for action items nobody tracks yet."""

from datetime import date
from typing import Any

from kyudo_api.contracts import AgendaItem, AgentName, Draft, Finding, Plan, PlanTask
from kyudo_api.graph.nodes.issues import issues
from kyudo_api.graph.state import KyudoState
from tests.graph.fakes import MONDAY_MORNING, RUN_ID, ScriptedSources, finding, make_deps, runtime

MINUTES_URL = "https://files.example.org/vsr-demo/minutes/2026-12-10.md"
OPEN_WORK = [
    "Fix SSE reconnect",
    "Add provenance badge",
    "Draft: Stream run events over SSE",
]


def action(number: int, title: str, due: date) -> Finding:
    return finding(
        f"minutes-action-{number}",
        "meeting",
        kind="action_item",
        title=title,
        summary="Open action item from the meeting on Thu 10 Dec.",
        due=due,
        people=["P3"],
        source_url=MINUTES_URL,
        source_label="Minutes Thu 10 Dec",
        confidence=0.9,
    )


JONAS = action(1, "Jonas Becker: fix the SSE reconnect before the demo", date(2026, 12, 18))
ANNA = action(2, "Anna Müller: send the abstract draft to Clara Weber", date(2026, 12, 16))
KHUSHAL = action(3, "Khushal Senghani: propose a new outline date", date(2026, 12, 17))
LENA = action(4, "Lena Schmidt: order the poster print", date(2026, 12, 15))
ISSUE_17 = finding("gitlab-issue-17", title="#17 Add provenance badge")


def line(item_id: str, fact: Finding) -> AgendaItem:
    return AgendaItem(id=item_id, text=fact.title, fact_ids=[fact.id], kind="action_item")


def state(
    *, agents: tuple[AgentName, ...] = ("project", "meeting"), agenda_facts: list[Finding]
) -> KyudoState:
    agenda = [line(f"a{n}", fact) for n, fact in enumerate(agenda_facts, start=1)]
    plan = Plan(
        goal="Prepare Thursday's group meeting",
        created_at=MONDAY_MORNING,
        tasks=[PlanTask(agent=agent, instruction="Collect") for agent in agents],
    )
    return {
        "run_id": RUN_ID,
        "goal": plan.goal,
        "group_id": "vsr-demo",
        "plan": plan,
        "findings": [JONAS, ANNA, KHUSHAL, LENA, ISSUE_17],
        "draft": Draft(run_id=RUN_ID, agenda=agenda, emails=[], removed=[]),
        "errors": [],
    }


async def run_node(
    run_state: KyudoState, sources: ScriptedSources
) -> tuple[dict[str, Any], list[str]]:
    deps, recorder = make_deps({}, sources=sources)
    result = await issues(run_state, runtime(deps))
    return result, recorder.messages("project")


async def test_untracked_action_items_on_the_agenda_become_issue_proposals() -> None:
    sources = ScriptedSources({}, open_work=OPEN_WORK)
    result, messages = await run_node(state(agenda_facts=[JONAS, ANNA, KHUSHAL, ISSUE_17]), sources)

    proposed = result["draft"].issues
    assert [(i.id, i.title, i.due, i.fact_ids) for i in proposed] == [
        ("i1", "Send the abstract draft to Clara Weber", date(2026, 12, 16), ["minutes-action-2"]),
        ("i2", "Propose a new outline date", date(2026, 12, 17), ["minutes-action-3"]),
    ]
    assert proposed[0].description == (
        "Open action item from the meeting on Thu 10 Dec. Not tracked in GitLab yet.\n\n"
        "- Owner: Anna Müller\n"
        "- Due: Wed 16 Dec\n\n"
        f"Source: [Minutes Thu 10 Dec]({MINUTES_URL})"
    )
    assert messages == ["Project proposes 2 GitLab issues for action items nobody tracks yet"]
    unchanged = state(agenda_facts=[JONAS, ANNA, KHUSHAL, ISSUE_17]).get("draft")
    assert unchanged is not None
    assert result["draft"].agenda == unchanged.agenda


async def test_action_items_left_off_the_agenda_are_not_proposed() -> None:
    sources = ScriptedSources({}, open_work=OPEN_WORK)
    result, _ = await run_node(state(agenda_facts=[ANNA]), sources)

    assert [i.title for i in result["draft"].issues] == ["Send the abstract draft to Clara Weber"]


async def test_without_a_gitlab_check_nothing_is_proposed_and_the_run_goes_on() -> None:
    sources = ScriptedSources({}, open_work=ConnectionError("GitLab did not answer"))
    result, messages = await run_node(state(agenda_facts=[ANNA, KHUSHAL]), sources)

    assert result == {}
    assert messages == ["Project could not check GitLab, so it proposes no issues"]


async def test_no_issues_when_the_plan_has_no_project_job_or_nothing_is_untracked() -> None:
    sources = ScriptedSources({}, open_work=OPEN_WORK)
    no_project, quiet = await run_node(state(agents=("meeting",), agenda_facts=[ANNA]), sources)
    all_tracked, silent = await run_node(state(agenda_facts=[JONAS, ISSUE_17]), sources)

    assert no_project == {}
    assert all_tracked == {}
    assert quiet == silent == []


async def test_at_most_three_issues_are_proposed() -> None:
    extra = [
        action(n, f"Lena Schmidt: prepare item {n} slides", date(2026, 12, 15)) for n in (5, 6)
    ]
    run_state = state(agenda_facts=[ANNA, KHUSHAL, LENA, *extra])
    run_state["findings"] = [*run_state["findings"], *extra]
    result, _ = await run_node(run_state, ScriptedSources({}, open_work=OPEN_WORK))

    assert [i.id for i in result["draft"].issues] == ["i1", "i2", "i3"]
