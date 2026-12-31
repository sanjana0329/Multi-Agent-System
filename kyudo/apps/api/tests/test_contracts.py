"""Contracts: every shared model builds from a realistic example and guards its invariants."""

from datetime import UTC, date, datetime

import pytest
from pydantic import ValidationError

from kyudo_api.contracts import (
    AgendaItem,
    Decision,
    DecisionResult,
    Draft,
    EmailDraft,
    Finding,
    IssueDraft,
    LlmCallView,
    LlmPanel,
    Person,
    Plan,
    PlanTask,
    Provenance,
    RemovedItem,
    RunDetail,
    RunEvent,
    RunSummary,
)

RETRIEVED = datetime(2026, 12, 14, 9, 30, tzinfo=UTC)


def make_issue_finding(**overrides: object) -> Finding:
    data: dict[str, object] = {
        "id": "gitlab-issue-14",
        "kind": "issue",
        "title": "#14 Fix SSE reconnect",
        "summary": "Assigned to P2. Open for 9 days.",
        "due": date(2026, 12, 18),
        "people": ["P2"],
        "labels": ["meeting", "backend"],
        "source_url": "https://gitlab.example.org/vsr/kyudo/-/issues/14",
        "source_label": "GitLab #14",
        "agent": "project",
        "retrieved_at": RETRIEVED,
        "confidence": 1.0,
        "reason": "due Fri 18 Dec",
        "raw": {"iid": 14, "state": "opened"},
    }
    data.update(overrides)
    return Finding.model_validate(data)


def test_finding_builds_from_a_gitlab_issue() -> None:
    finding = make_issue_finding()
    assert finding.title == "#14 Fix SSE reconnect"
    assert finding.due == date(2026, 12, 18)
    assert finding.agent == "project"


@pytest.mark.parametrize("confidence", [-0.1, 1.2])
def test_finding_rejects_confidence_outside_zero_to_one(confidence: float) -> None:
    with pytest.raises(ValidationError):
        make_issue_finding(confidence=confidence)


def test_finding_rejects_a_timestamp_without_time_zone() -> None:
    with pytest.raises(ValidationError):
        make_issue_finding(retrieved_at=datetime(2026, 12, 14, 9, 30))  # noqa: DTZ001


def test_finding_never_sends_the_raw_payload_to_clients() -> None:
    payload = make_issue_finding().model_dump(mode="json")
    assert "raw" not in payload
    assert payload["retrieved_at"] == "2026-12-14T09:30:00Z"


def test_person_is_built_from_the_group_list() -> None:
    person = Person(
        id="P3", display_name="Anna Müller", role="thesis_student", email="p3@example.org"
    )
    assert person.role == "thesis_student"


def test_person_rejects_an_unknown_role() -> None:
    with pytest.raises(ValidationError):
        Person.model_validate(
            {"id": "P9", "display_name": "Guest", "role": "visitor", "email": "guest@example.org"}
        )


def test_provenance_accepts_only_the_four_verification_states() -> None:
    proof = Provenance(
        fact_id="gitlab-issue-14",
        source_url="https://gitlab.example.org/vsr/kyudo/-/issues/14",
        source_label="GitLab #14",
        agent="project",
        retrieved_at=RETRIEVED,
        confidence=1.0,
        verification="verified",
    )
    assert proof.verification == "verified"
    with pytest.raises(ValidationError):
        proof.model_validate({**proof.model_dump(), "verification": "probably"})


def test_plan_lists_the_coordinator_tasks_for_a_goal() -> None:
    plan = Plan(
        goal="Prepare Thursday's group meeting",
        tasks=[
            PlanTask(
                agent="project", instruction="Open issues for the meeting", parameters={"days": 7}
            ),
            PlanTask(agent="research", instruction="New papers on provenance", parameters={}),
        ],
        created_at=RETRIEVED,
    )
    assert [task.agent for task in plan.tasks] == ["project", "research"]


def test_draft_holds_agenda_emails_and_removed_items() -> None:
    draft = Draft(
        run_id="run-001",
        agenda=[
            AgendaItem(
                id="a1",
                text="#14 Fix SSE reconnect is due Fri 18 Dec",
                fact_ids=["gitlab-issue-14"],
                owner="P2",
                kind="deadline",
            )
        ],
        emails=[
            EmailDraft(
                id="e1",
                to=["p2@example.org"],
                subject="Agenda for Thursday 17 Dec",
                body="Hi P2, issue #14 is on Thursday's agenda.",
                fact_ids=["gitlab-issue-14"],
            )
        ],
        removed=[
            RemovedItem(item_id="a9", text="Room booking", reason="No source for: room booking")
        ],
    )
    assert draft.removed[0].reason.startswith("No source")


def test_email_draft_rejects_an_invalid_recipient() -> None:
    with pytest.raises(ValidationError):
        EmailDraft(id="e2", to=["not-an-address"], subject="x", body="y", fact_ids=[])


def test_run_event_reports_agent_progress() -> None:
    event = RunEvent(
        run_id="run-001",
        agent="research",
        status="done",
        message="Research found 2 new papers",
        finding_count=2,
        at=RETRIEVED,
    )
    assert event.finding_count == 2


def test_run_summary_shows_goal_and_status_for_recent_runs() -> None:
    run = RunSummary(
        id="run-001",
        goal="Prepare Thursday's group meeting",
        status="awaiting_approval",
        created_at=RETRIEVED,
    )
    assert run.status == "awaiting_approval"


def test_decision_edit_carries_the_new_text() -> None:
    decision = Decision(id="e1", decision="edit", text="Hi P2, please bring the demo.")
    assert decision.text is not None
    with pytest.raises(ValidationError):
        Decision.model_validate({"id": "e1", "decision": "send"})


def test_run_detail_has_no_plan_while_queued() -> None:
    run = RunSummary(id="run-002", goal="Plan the week", status="queued", created_at=RETRIEVED)
    assert RunDetail(run=run, plan=None).plan is None


def test_decision_result_lists_approved_and_rejected_ids() -> None:
    result = DecisionResult(approved=["e1", "a1"], rejected=["a5"])
    assert result.rejected == ["a5"]


def test_agenda_item_is_not_checked_until_the_evidence_checker_says_otherwise() -> None:
    item = AgendaItem(id="a1", text="#14 Fix SSE reconnect", fact_ids=["14"], kind="deadline")
    assert item.verification == "not_checked"
    with pytest.raises(ValidationError):
        AgendaItem.model_validate({**item.model_dump(), "verification": "probably"})


def test_a_draft_from_before_issues_existed_still_loads_with_no_issues() -> None:
    stored = {"run_id": "run-001", "agenda": [], "emails": [], "removed": []}
    assert Draft.model_validate(stored).issues == []


def test_issue_draft_carries_title_description_due_date_and_its_facts() -> None:
    issue = IssueDraft(
        id="i1",
        title="Send the abstract draft to Clara Weber",
        description="Action item from the meeting on Thu 10 Dec.",
        due=date(2026, 12, 16),
        fact_ids=["minutes-action-2"],
    )
    draft = Draft(run_id="run-001", agenda=[], emails=[], removed=[], issues=[issue])
    assert draft.issues[0].due == date(2026, 12, 16)
    with pytest.raises(ValidationError):
        IssueDraft(id="i2", title=" ", description="x", fact_ids=["f"])


def test_run_event_link_is_optional_and_points_to_what_was_done() -> None:
    event = RunEvent(
        run_id="run-001",
        agent="project",
        status="done",
        message="Project created GitLab issue #31: Send the abstract draft",
        finding_count=1,
        at=RETRIEVED,
        link="https://gitlab.example.org/vsr-demo/kyudo-demo/-/issues/31",
    )
    assert event.link is not None
    assert RunEvent.model_validate({**event.model_dump(), "link": None}).link is None


def test_llm_panel_shows_each_call_with_its_server_and_the_saia_budget() -> None:
    call = LlmCallView(
        task="Writing the agenda",
        agent="meeting",
        endpoint="saia",
        model="qwen3.5-397b-a17b",
        ok=True,
        attempts=1,
        latency_ms=2140,
        at=RETRIEVED,
        request_preview="Open action item of P3: send the abstract draft to P1.",
    )
    panel = LlmPanel(
        run_id="run-001",
        calls=[call],
        saia_used_last_minute=3,
        saia_limit_per_minute=10,
        vsr_window="21:30-23:30",
        vsr_open_now=False,
    )
    assert panel.calls[0].endpoint == "saia"
    with pytest.raises(ValidationError):
        LlmCallView.model_validate({**call.model_dump(), "endpoint": "openai"})
