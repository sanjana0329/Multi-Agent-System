# Owner: M02 Dhaval · Phase 2
"""Project agent rules: which GitLab items matter for this meeting, and why."""

from datetime import date, datetime, timedelta
from enum import IntEnum
from typing import NamedTuple

from kyudo_api.contracts import Finding
from kyudo_api.util.format import berlin_date, format_day, format_due

# Counted from the meeting: what is due by the next weekly meeting belongs in this one.
DUE_WINDOW = timedelta(days=7)
MEETING_LABEL = "meeting"
STALE_AFTER_DAYS = 7
REVIEW_AFTER_DAYS = 2


class _Rule(IntEnum):
    """The rules from most to least urgent; overdue is the DUE rule with negative days."""

    DUE = 1
    LABEL = 2
    STALE = 3
    REVIEW = 4


class _Reason(NamedTuple):
    """Why one rule picked an item; the smaller (rule, days), the more urgent."""

    rule: _Rule
    days: int
    text: str


def select_for_meeting(
    findings: list[Finding], today: date, meeting_day: date, limit: int = 8
) -> list[Finding]:
    """Return the most urgent findings for the meeting, each with a readable reason."""
    unique = {finding.id: finding for finding in findings}.values()
    matches = [(finding, _reasons(finding, today, meeting_day)) for finding in unique]
    selected = [(finding, reasons) for finding, reasons in matches if reasons]
    selected.sort(key=lambda match: _urgency(match[1]))
    return [
        finding.model_copy(update={"reason": ", ".join(reason.text for reason in reasons)})
        for finding, reasons in selected[:limit]
    ]


def _reasons(finding: Finding, today: date, meeting_day: date) -> list[_Reason]:
    """Every reason that applies to this item, most urgent rule first."""
    candidates = [
        _due_reason(finding, today, meeting_day),
        _label_reason(finding),
        _stale_reason(finding, today),
        _review_reason(finding, today),
    ]
    return [reason for reason in candidates if reason is not None]


def _urgency(reasons: list[_Reason]) -> tuple[int, int]:
    """Sort key of an item: its most urgent rule first, then the days within that rule."""
    return reasons[0].rule, reasons[0].days


def _due_reason(finding: Finding, today: date, meeting_day: date) -> _Reason | None:
    """'3 days overdue', or 'due Fri 18 Dec' when due at most a week after the meeting."""
    if finding.due is None or finding.due > meeting_day + DUE_WINDOW:
        return None
    days_left = (finding.due - today).days
    overdue = days_left < 0
    text = format_due(finding.due, today=today) if overdue else f"due {format_day(finding.due)}"
    return _Reason(_Rule.DUE, days_left, text)


def _label_reason(finding: Finding) -> _Reason | None:
    """'labelled for the meeting' when someone put the label 'meeting' on the item."""
    if not any(label.casefold() == MEETING_LABEL for label in finding.labels):
        return None
    return _Reason(_Rule.LABEL, 0, "labelled for the meeting")


def _stale_reason(finding: Finding, today: date) -> _Reason | None:
    """'no activity for 9 days' when nobody touched the item for more than a week."""
    idle_days = _days_since_update(finding, today)
    if idle_days is None or idle_days <= STALE_AFTER_DAYS:
        return None
    return _Reason(_Rule.STALE, -idle_days, f"no activity for {idle_days} days")


def _review_reason(finding: Finding, today: date) -> _Reason | None:
    """'waiting for review for 3 days' for a ready merge request nobody has touched since."""
    if finding.kind != "merge_request" or finding.raw.get("draft"):
        return None
    waiting_days = _days_since_update(finding, today)
    if waiting_days is None or waiting_days <= REVIEW_AFTER_DAYS:
        return None
    return _Reason(_Rule.REVIEW, -waiting_days, f"waiting for review for {waiting_days} days")


def _days_since_update(finding: Finding, today: date) -> int | None:
    """Berlin calendar days since GitLab last saw a change; None when the time is unreadable."""
    updated_at = finding.raw.get("updated_at")
    if not isinstance(updated_at, str):
        return None
    try:
        return (today - berlin_date(datetime.fromisoformat(updated_at))).days
    except (ValueError, OverflowError):
        return None
