"""A whole run: plan, collect, agenda, e-mails, issues, check, pause, resume, send."""

from typing import Any, cast

from langchain_core.runnables import RunnableConfig
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.types import Command

from kyudo_api.contracts import Draft, Finding, Plan
from kyudo_api.graph.build import DIAGRAM, build_graph, diagram
from kyudo_api.graph.deps import SourceNotReady
from kyudo_api.graph.nodes.approval import send
from kyudo_api.graph.nodes.communication import PURPOSE as EMAILS
from kyudo_api.graph.nodes.coordinator import PURPOSE as PLAN
from kyudo_api.graph.nodes.meeting import PURPOSE as AGENDA
from kyudo_api.graph.state import KyudoState, checkpoint_serde
from tests.graph.fakes import RUN_ID, ScriptedSources, finding, make_deps, runtime

CONFIG: RunnableConfig = {"configurable": {"thread_id": RUN_ID}}
START: KyudoState = {
    "run_id": RUN_ID,
    "goal": "Prepare Thursday's group meeting",
    "group_id": "vsr-demo",
    "findings": [],
    "errors": [],
}
JONAS = "jonas.becker@example.org"
ANNA = "anna.mueller@example.org"

NO_EMAILS_PLANNED = {"write_emails": False}
PLAN_ANSWER = {
    "jobs": [
        {"agent": "project", "instruction": "Open GitLab work"},
        {"agent": "research", "instruction": "New papers", "keywords": ["provenance"]},
        {"agent": "teaching", "instruction": "Course deadlines"},
    ],
    "write_emails": True,
}
AGENDA_ANSWER = {
    "items": [
        {
            "text": "#14 Fix SSE reconnect is due Fri 18 Dec",
            "fact_ids": ["14", "minutes-action-1"],
            "owner": "P2",
            "kind": "deadline",
        },
        {
            "text": "New paper on provenance",
            "fact_ids": ["arxiv-1"],
            "owner": None,
            "kind": "paper",
        },
        {
            "text": "Room 1/B201 is booked for Thursday",
            "fact_ids": ["room-booking"],
            "owner": None,
            "kind": "update",
        },
        {"text": "Bring cake", "fact_ids": [], "owner": None, "kind": "update"},
    ]
}
EMAILS_ANSWER = {
    "emails": [
        {
            "to": ["P2"],
            "subject": "SSE reconnect due Fri 18 Dec",
            "body": "Hi P2, please fix #14.",
            "fact_ids": ["14"],
        },
        {"to": ["P3"], "subject": "Abstract", "body": "Hi P3, see the agenda.", "fact_ids": ["14"]},
    ]
}


def _sources() -> ScriptedSources:
    return ScriptedSources(
        {
            "project": [finding("14", reason="due Fri 18 Dec")],
            "research": [finding("arxiv-1", "research", kind="paper")],
            "teaching": SourceNotReady("the course calendar is not connected yet"),
            "meeting": [finding("minutes-action-1", "meeting", kind="action_item", people=["P2"])],
        }
    )


def _scripted(allowed: frozenset[str] = frozenset({JONAS})) -> tuple[Any, Any]:
    return make_deps(
        {PLAN: PLAN_ANSWER, AGENDA: AGENDA_ANSWER, EMAILS: EMAILS_ANSWER},
        sources=_sources(),
        allowed=allowed,
    )


async def test_people_with_points_on_the_agenda_get_e_mails_even_if_the_plan_says_no() -> None:
    # 10 Dec: the VSR model planned "Prepare Thursday's group meeting" without e-mails.
    deps, recorder = make_deps(
        {PLAN: PLAN_ANSWER | NO_EMAILS_PLANNED, AGENDA: AGENDA_ANSWER, EMAILS: EMAILS_ANSWER},
        sources=_sources(),
        allowed=frozenset({JONAS}),
    )
    graph = build_graph(InMemorySaver())

    await graph.ainvoke(START, CONFIG, context=deps)

    checked = (await graph.aget_state(CONFIG)).values["checked_draft"]
    assert [email.to for email in checked.emails] == [[JONAS], [ANNA]]
    assert recorder.messages("communication")[-1] == "Communication drafted 2 e-mails"


async def test_an_agenda_without_anyone_responsible_needs_no_e_mails() -> None:
    items = cast(list[dict[str, Any]], AGENDA_ANSWER["items"])
    papers_only = {"items": [item for item in items if item["owner"] is None]}
    deps, recorder = make_deps(
        {PLAN: PLAN_ANSWER | NO_EMAILS_PLANNED, AGENDA: papers_only, EMAILS: EMAILS_ANSWER},
        sources=_sources(),
        allowed=frozenset({JONAS}),
    )
    graph = build_graph(InMemorySaver())

    await graph.ainvoke(START, CONFIG, context=deps)

    checked = (await graph.aget_state(CONFIG)).values["checked_draft"]
    assert checked.emails == []
    assert recorder.messages("communication") == []


async def test_the_run_pauses_at_approval_with_a_sourced_agenda() -> None:
    deps, recorder = _scripted()
    graph = build_graph(InMemorySaver())

    result = await graph.ainvoke(START, CONFIG, context=deps)

    assert "__interrupt__" in result
    snapshot = await graph.aget_state(CONFIG)
    assert snapshot.next == ("approval",)
    checked = snapshot.values["checked_draft"]
    assert [item.text for item in checked.agenda] == [
        "#14 Fix SSE reconnect is due Fri 18 Dec",
        "New paper on provenance",
    ]
    assert {item.reason for item in checked.removed} == {
        "No source for: Bring cake",
        "No source for: Room 1/B201 is booked for Thursday (1 of 1 fact has no source)",
    }
    assert [email.to for email in checked.emails] == [[JONAS], [ANNA]]
    assert snapshot.values["confidence"] == {"a1": 1.0, "a2": 1.0, "e1": 1.0, "e2": 1.0, "i1": 1.0}
    assert [(issue.id, issue.fact_ids) for issue in checked.issues] == [
        ("i1", ["minutes-action-1"])
    ]
    assert [item.verification for item in checked.agenda] == ["verified", "verified"]
    assert (
        recorder.messages("teaching")[-1]
        == "Teaching skipped: the course calendar is not connected yet"
    )
    assert recorder.messages("evidence")[-1] == "Evidence Checker removed 1 item without a source"
    assert {fact.id for fact in recorder.stored} == {"14", "arxiv-1", "minutes-action-1"}
    assert recorder.sent == []
    assert recorder.created == []


async def test_after_a_restart_only_the_approved_emails_are_sent_to_allowed_addresses() -> None:
    saver = InMemorySaver(serde=checkpoint_serde())  # blocks every type it does not list
    deps, recorder = _scripted()
    await build_graph(saver).ainvoke(START, CONFIG, context=deps)

    restarted = build_graph(saver)  # a new process: same checkpoints, fresh graph
    waiting = (await restarted.aget_state(CONFIG)).values
    assert isinstance(waiting["checked_draft"], Draft)
    assert isinstance(waiting["plan"], Plan)
    assert all(isinstance(fact, Finding) for fact in waiting["findings"])
    decisions = [
        {"id": "e1", "decision": "edit", "text": "Hi Jonas, please fix #14 by Friday."},
        {"id": "e2", "decision": "approve"},
        {"id": "a1", "decision": "approve"},
    ]
    result = await restarted.ainvoke(Command(resume=decisions), CONFIG, context=deps)

    assert [(email.id, email.to, email.body) for email in recorder.sent] == [
        ("e1", [JONAS], "Hi Jonas, please fix #14 by Friday.")
    ]
    [outgoing] = recorder.outgoing
    assert outgoing.run_id == RUN_ID
    assert [(fact.id, fact.source_label) for fact in outgoing.sources] == [("14", "GitLab 14")]
    assert result["sent"] == ["e1"]
    assert result["errors"] == ["E-mail e2 not sent: no recipient on the allow-list"]
    assert (await restarted.aget_state(CONFIG)).next == ()


async def test_rejected_emails_are_never_sent() -> None:
    deps, recorder = _scripted(allowed=frozenset({JONAS, ANNA}))
    graph = build_graph(InMemorySaver())
    await graph.ainvoke(START, CONFIG, context=deps)

    reject_all = [{"id": "e1", "decision": "reject"}, {"id": "e2", "decision": "reject"}]
    await graph.ainvoke(Command(resume=reject_all), CONFIG, context=deps)

    assert recorder.sent == []
    assert recorder.created == []


async def test_an_approved_issue_is_created_once_with_its_edited_text_and_a_link() -> None:
    deps, recorder = _scripted()
    graph = build_graph(InMemorySaver())
    await graph.ainvoke(START, CONFIG, context=deps)

    decisions = [{"id": "i1", "decision": "edit", "text": "Please fix #14 before Friday."}]
    result = await graph.ainvoke(Command(resume=decisions), CONFIG, context=deps)
    await send(cast(KyudoState, result), runtime(deps))  # a retry must not create it again

    assert [(run_id, issue.id, issue.description) for run_id, issue in recorder.created] == [
        (RUN_ID, "i1", "Please fix #14 before Friday.")
    ]
    assert result["sent"] == ["i1"]
    [created] = [event for event in recorder.events if event.link]
    assert created.agent == "project"
    assert created.message == "Project created GitLab issue #31: Fact minutes-action-1"
    assert created.link == "https://gitlab.example.org/vsr-demo/kyudo-demo/-/issues/31"


async def test_without_a_demo_project_approved_issues_are_only_prepared() -> None:
    deps, recorder = _scripted()
    recorder.tracker_ready = False
    graph = build_graph(InMemorySaver())
    await graph.ainvoke(START, CONFIG, context=deps)

    result = await graph.ainvoke(
        Command(resume=[{"id": "i1", "decision": "approve"}]), CONFIG, context=deps
    )

    assert result["sent"] == []
    assert recorder.messages("project")[-1] == (
        "Project prepared 1 approved issue (no GitLab demo project is set up, so none was created)"
    )


async def test_a_failing_gitlab_stops_only_the_issue_and_the_emails_still_go_out() -> None:
    deps, recorder = _scripted()
    recorder.tracker_error = ConnectionError("GitLab is down")
    graph = build_graph(InMemorySaver())
    await graph.ainvoke(START, CONFIG, context=deps)

    decisions = [{"id": "i1", "decision": "approve"}, {"id": "e1", "decision": "approve"}]
    result = await graph.ainvoke(Command(resume=decisions), CONFIG, context=deps)

    assert result["sent"] == ["e1"]
    assert result["errors"] == ["Issue i1 not created: ConnectionError"]


async def test_without_any_llm_answer_the_run_still_reaches_approval() -> None:
    deps, recorder = make_deps({}, sources=_sources())  # the fake LLM knows no answers
    graph = build_graph(InMemorySaver())

    await graph.ainvoke(START, CONFIG, context=deps)

    snapshot = await graph.aget_state(CONFIG)
    checked = snapshot.values["checked_draft"]
    assert snapshot.next == ("approval",)
    assert {item.fact_ids[0] for item in checked.agenda} == {"14", "arxiv-1", "minutes-action-1"}
    assert [email.to for email in checked.emails] == [[JONAS]]
    assert recorder.messages("coordinator")[-1].startswith(
        "Coordinator used the standard meeting plan"
    )


def test_the_graph_diagram_in_the_docs_is_up_to_date() -> None:
    assert DIAGRAM.read_text(encoding="utf-8") == diagram()


async def test_with_the_pseudonymiser_names_never_reach_the_llm_and_ids_still_work() -> None:
    # Behind the pseudonymiser a real model only ever sees and answers person ids.
    answers: dict[str, Any] = {
        PLAN: PLAN_ANSWER,
        AGENDA: {
            "items": [
                {
                    "text": "P2 fixes the SSE reconnect",
                    "fact_ids": ["minutes-action-1"],
                    "owner": "P2",
                    "kind": "action_item",
                }
            ]
        },
        EMAILS: {
            "emails": [
                {
                    "to": ["P2"],
                    "subject": "SSE reconnect",
                    "body": "Hi P2, see the agenda.",
                    "fact_ids": ["minutes-action-1"],
                }
            ]
        },
    }
    jonas_minutes = finding(
        "minutes-action-1",
        "meeting",
        kind="action_item",
        title="Jonas Becker: fix the SSE reconnect before the demo",
        people=["P2"],
    )
    sources = ScriptedSources({"meeting": [jonas_minutes]})
    deps, recorder = make_deps(answers, sources=sources, allowed=frozenset({JONAS}), masked=True)
    graph = build_graph(InMemorySaver())

    await graph.ainvoke(START, CONFIG, context=deps)

    prompts = " ".join(m.content for call in recorder.backend.calls for m in call.messages)
    assert "Jonas" not in prompts and "Becker" not in prompts
    checked = (await graph.aget_state(CONFIG)).values["checked_draft"]
    assert [(item.text, item.owner) for item in checked.agenda] == [
        ("Jonas Becker fixes the SSE reconnect", "P2")
    ]
    assert [(email.to, email.body) for email in checked.emails] == [
        ([JONAS], "Hi Jonas Becker, see the agenda.")
    ]
