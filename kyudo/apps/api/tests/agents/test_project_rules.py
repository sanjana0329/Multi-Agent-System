"""Project agent rules: the few GitLab items that matter for the meeting, each with a reason."""

from datetime import date
from pathlib import Path
from typing import Any

import pytest

from kyudo_api.agents.project_rules import select_for_meeting
from kyudo_api.connectors.gitlab_client import (
    load_fixture,
    normalise_issue,
    normalise_merge_request,
)
from kyudo_api.contracts import Finding

PROJECT_URL = "https://gitlab.example.org/vsr-demo/kyudo-demo"
TODAY = date(2026, 12, 14)  # Monday of the demo week
MEETING_DAY = date(2026, 12, 17)  # the weekly group meeting on Thursday
FRESH = "2026-12-13T09:00:00.000Z"  # updated yesterday, so no "no activity" reason


def _issue(number: int, **fields: Any) -> Finding:
    """An open issue as the Phase 1 normaliser returns it; quiet unless a field says otherwise."""
    raw = {"iid": number, "title": f"Issue {number}", "state": "opened", "updated_at": FRESH}
    return normalise_issue(raw | fields, PROJECT_URL)


def _merge_request(number: int, **fields: Any) -> Finding:
    """An open, non-draft merge request as the Phase 1 normaliser returns it."""
    raw = {"iid": number, "title": f"Change {number}", "state": "opened", "draft": False}
    return normalise_merge_request(raw | {"updated_at": FRESH} | fields, PROJECT_URL)


def _reasons(findings: list[Finding]) -> dict[str, str | None]:
    """What was selected and why, e.g. {'GitLab #14': 'due Fri 18 Dec'}."""
    selected = select_for_meeting(findings, TODAY, MEETING_DAY)
    return {finding.source_label: finding.reason for finding in selected}


def test_issue_due_within_a_week_of_the_meeting_is_selected() -> None:
    findings = [
        _issue(1, due_date="2026-12-18"),
        _issue(2, due_date="2026-12-24"),
        _issue(3, due_date="2026-12-25"),
        _issue(4),
    ]

    assert _reasons(findings) == {
        "GitLab #1": "due Fri 18 Dec",
        "GitLab #2": "due Thu 24 Dec",
    }


def test_overdue_issue_says_how_late_it_is() -> None:
    findings = [_issue(1, due_date="2026-12-11"), _issue(2, due_date="2026-12-14")]

    assert _reasons(findings) == {
        "GitLab #1": "3 days overdue",
        "GitLab #2": "due Mon 14 Dec",
    }


def test_issue_labelled_meeting_is_selected() -> None:
    findings = [_issue(1, labels=["frontend", "Meeting"]), _issue(2, labels=["backend"])]

    assert _reasons(findings) == {"GitLab #1": "labelled for the meeting"}


def test_issue_without_activity_for_more_than_a_week_is_selected() -> None:
    findings = [
        _issue(1, updated_at="2026-12-05T10:00:00.000Z"),
        _issue(2, updated_at="2026-12-07T10:00:00.000Z"),
        # 23:30 UTC on the 6th is already the 7th in Berlin: exactly 7 days, not more.
        _issue(3, updated_at="2026-12-06T23:30:00.000Z"),
    ]

    assert _reasons(findings) == {"GitLab #1": "no activity for 9 days"}


@pytest.mark.parametrize(
    "updated_at",
    [None, "", "last week", "2026-11-30T10:00:00", "9999-12-31T23:59:59Z", 1764500000],
)
def test_unreadable_update_time_never_crashes_or_invents_a_reason(updated_at: Any) -> None:
    findings = [
        _issue(1, updated_at=updated_at),
        _issue(2, updated_at=updated_at, labels=["meeting"]),
    ]

    assert _reasons(findings) == {"GitLab #2": "labelled for the meeting"}


def test_finding_without_raw_data_never_crashes() -> None:
    finding = _issue(1, due_date="2026-12-18").model_copy(update={"raw": {}})

    assert _reasons([finding]) == {"GitLab #1": "due Fri 18 Dec"}


def test_missing_update_time_alone_is_no_reason_for_the_meeting() -> None:
    assert _reasons([_issue(1).model_copy(update={"raw": {}})]) == {}


def test_merge_request_waiting_for_review_for_more_than_two_days_is_selected() -> None:
    findings = [
        _merge_request(1, updated_at="2026-12-11T10:00:00.000Z"),
        _merge_request(2, updated_at="2026-12-12T10:00:00.000Z"),
        _merge_request(3, updated_at="2026-12-11T10:00:00.000Z", draft=True),
        _issue(4, updated_at="2026-12-11T10:00:00.000Z"),
    ]

    assert _reasons(findings) == {"GitLab !1": "waiting for review for 3 days"}


def test_item_matching_several_rules_appears_once_with_all_reasons() -> None:
    stale = "2026-12-04T10:00:00.000Z"
    findings = [
        _issue(1, due_date="2026-12-18", labels=["meeting"]),
        _merge_request(2, updated_at=stale),
    ]

    selected = select_for_meeting(findings, TODAY, MEETING_DAY)

    assert [(finding.id, finding.reason) for finding in selected] == [
        ("gitlab-issue-1", "due Fri 18 Dec, labelled for the meeting"),
        ("gitlab-mr-2", "no activity for 10 days, waiting for review for 10 days"),
    ]


def test_most_urgent_items_come_first() -> None:
    findings = [
        _merge_request(1, updated_at="2026-12-11T10:00:00.000Z"),  # review, 3 days
        _merge_request(2, updated_at="2026-12-09T10:00:00.000Z"),  # review, 5 days
        _issue(3, updated_at="2026-12-04T10:00:00.000Z"),  # no activity, 10 days
        _issue(4, updated_at="2026-11-30T10:00:00.000Z"),  # no activity, 14 days
        _issue(5, labels=["meeting"]),
        _issue(6, due_date="2026-12-21"),
        _issue(7, due_date="2026-12-15"),
        _issue(8, due_date="2026-12-11"),  # overdue
    ]

    selected = select_for_meeting(findings, TODAY, MEETING_DAY)

    assert [finding.source_label for finding in selected] == [
        "GitLab #8",
        "GitLab #7",
        "GitLab #6",
        "GitLab #5",
        "GitLab #4",
        "GitLab #3",
        "GitLab !2",
        "GitLab !1",
    ]


def test_limit_keeps_only_the_most_urgent_items() -> None:
    findings = [_issue(number, due_date=f"2026-12-{24 - number}") for number in range(1, 11)]

    top_two = select_for_meeting(findings, TODAY, MEETING_DAY, limit=2)

    assert [finding.source_label for finding in top_two] == ["GitLab #10", "GitLab #9"]
    assert len(select_for_meeting(findings, TODAY, MEETING_DAY)) == 8


def test_same_finding_passed_in_twice_is_listed_once() -> None:
    finding = _issue(1, labels=["meeting"])

    selected = select_for_meeting([finding, finding], TODAY, MEETING_DAY)

    assert [item.id for item in selected] == ["gitlab-issue-1"]


def test_demo_week_selects_four_items_with_readable_reasons() -> None:
    issues = load_fixture(Path("gitlab/issues.json"))
    merge_requests = load_fixture(Path("gitlab/merge_requests.json"))

    selected = select_for_meeting(issues + merge_requests, TODAY, MEETING_DAY)

    assert [(finding.title, finding.reason) for finding in selected] == [
        ("#14 Fix SSE reconnect", "due Fri 18 Dec"),
        ("#17 Add provenance badge", "labelled for the meeting"),
        ("#9 Document the SPARQL endpoint setup", "no activity for 14 days"),
        ("!24 Add provenance badge component", "waiting for review for 4 days"),
    ]


def test_selected_finding_keeps_its_source_and_the_input_stays_unchanged() -> None:
    finding = _issue(1, due_date="2026-12-18")

    [selected] = select_for_meeting([finding], TODAY, MEETING_DAY)

    assert finding.reason is None
    assert selected == finding.model_copy(update={"reason": "due Fri 18 Dec"})


def test_nothing_to_discuss_gives_an_empty_list() -> None:
    assert select_for_meeting([], TODAY, MEETING_DAY) == []
