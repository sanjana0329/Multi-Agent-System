# Owner: M05 Khushal · Phase 2
"""Deadline finder for the Teaching and Student agents."""

import re
from datetime import UTC, date, datetime, timedelta
from typing import Any

from kyudo_api.connectors.ical_client import CalendarEvent
from kyudo_api.contracts import Finding
from kyudo_api.util.format import berlin_date, format_day, format_day_time, format_due

# Open work that is late stays visible for two weeks, then it is old news.
OVERDUE_DAYS = 14
# Calendar entries that are deadlines, not regular dates such as the weekly lecture.
DEADLINE_WORDS = re.compile(r"\b(due|deadline|exam|submission)\b", re.IGNORECASE)


def course_deadlines(
    course: dict[str, Any], events: list[CalendarEvent], today: date, horizon_days: int = 7
) -> list[Finding]:
    """Return Findings for exercise sheets and course dates (agent 'teaching')."""
    last_day = today + timedelta(days=horizon_days)
    retrieved_at = datetime.now(UTC)
    findings = []
    # Sheets start at today: once a sheet's due date has passed, submission is closed.
    for sheet in course.get("sheets", []):
        due_at = datetime.fromisoformat(str(sheet["due"]))
        if today <= berlin_date(due_at) <= last_day:
            findings.append(_sheet_finding(course, sheet, due_at, today, retrieved_at))
    sheets_found = [(finding.due, _name(finding.title)) for finding in findings]
    for course_date in course.get("dates", []):
        start = date.fromisoformat(str(course_date["start"]))
        if today <= start <= last_day:
            findings.append(_date_finding(course, course_date, start, retrieved_at))
    for event in events:
        due = berlin_date(event.start)
        is_new = not any(
            day == due and _same_item(sheet, _name(event.title)) for day, sheet in sheets_found
        )
        if DEADLINE_WORDS.search(event.title) and today <= due <= last_day and is_new:
            findings.append(_event_finding(course, event, due, today, retrieved_at))
    return _most_urgent_first(findings)


def _sheet_finding(
    course: dict[str, Any],
    sheet: dict[str, Any],
    due_at: datetime,
    today: date,
    retrieved_at: datetime,
) -> Finding:
    """One exercise sheet deadline, e.g. reason 'due Wed 16 Dec'."""
    due = berlin_date(due_at)
    return Finding(
        id=f"course-{sheet['id']}",
        kind="deadline",
        title=sheet["title"],
        summary=f"{sheet['title']} is due {format_day_time(due_at)}.",
        due=due,
        source_url=course["course"]["url"],
        source_label=course["source_label"],
        agent="teaching",
        retrieved_at=retrieved_at,
        confidence=1.0,
        reason=_reason(due, today),
    )


def _event_finding(
    course: dict[str, Any], event: CalendarEvent, due: date, today: date, retrieved_at: datetime
) -> Finding:
    """A deadline that is only in the course calendar, e.g. reason 'due Fri 18 Dec'."""
    return Finding(
        id=f"calendar-{event.uid.split('@')[0]}-{due.isoformat()}",
        kind="deadline",
        title=event.title,
        summary=f"{event.title} on {format_day_time(event.start)}.",
        due=due,
        source_url=course["course"]["calendar_url"],
        source_label=event.source_label,
        agent="teaching",
        retrieved_at=retrieved_at,
        confidence=1.0,
        reason=_reason(due, today),
    )


def _date_finding(
    course: dict[str, Any], course_date: dict[str, Any], start: date, retrieved_at: datetime
) -> Finding:
    """One course date, e.g. reason 'Mon 21 Dec – Sun 3 Jan'."""
    end = date.fromisoformat(str(course_date.get("end") or start))
    when = format_day(start) if end == start else f"{format_day(start)} – {format_day(end)}"
    return Finding(
        id=f"course-{course_date['id']}",
        kind="event",
        title=course_date["title"],
        summary=f"{course_date['title']}: {when}.",
        due=start,
        source_url=course["course"]["url"],
        source_label=course["source_label"],
        agent="teaching",
        retrieved_at=retrieved_at,
        confidence=1.0,
        reason=when,
    )


def thesis_deadlines(theses: dict[str, Any], today: date, horizon_days: int = 7) -> list[Finding]:
    """Return Findings for thesis milestones (agent 'student')."""
    first_day = today - timedelta(days=OVERDUE_DAYS)
    last_day = today + timedelta(days=horizon_days)
    retrieved_at = datetime.now(UTC)
    findings = []
    for thesis in theses.get("theses", []):
        for milestone in thesis.get("milestones", []):
            due = date.fromisoformat(str(milestone["due"]))
            if milestone.get("done") or not first_day <= due <= last_day:
                continue
            findings.append(
                Finding(
                    id=milestone["id"],
                    kind="thesis_milestone",
                    title=f"{thesis['student']}: {milestone['title']}",
                    summary=_milestone_summary(thesis, milestone, due, today),
                    due=due,
                    people=[thesis["student"]],
                    source_url=theses["source_url"],
                    source_label=theses["source_label"],
                    agent="student",
                    retrieved_at=retrieved_at,
                    confidence=1.0,
                    reason=_reason(due, today),
                )
            )
    return _most_urgent_first(findings)


def _milestone_summary(
    thesis: dict[str, Any], milestone: dict[str, Any], due: date, today: date
) -> str:
    """'Abstract for P3's master thesis 'Provenance badges ...' is due Fri 18 Dec.'"""
    kind = " ".join(part for part in (thesis.get("type"), "thesis") if part)
    topic = f" '{thesis['title']}'" if thesis.get("title") else ""
    tense = "was" if due < today else "is"
    return (
        f"{milestone['title']} for {thesis['student']}'s {kind}{topic}"
        f" {tense} due {format_day(due)}."
    )


def _most_urgent_first(findings: list[Finding]) -> list[Finding]:
    """Earliest due day first, so overdue work tops the list."""
    return sorted(findings, key=lambda finding: finding.due or date.max)


def _name(text: str) -> str:
    """A title reduced for comparing: 'Exercise sheet 7 due' -> 'exercise sheet 7'."""
    words = re.findall(r"\w+", DEADLINE_WORDS.sub(" ", text).casefold())
    return " ".join(words)


def _same_item(sheet_name: str, event_name: str) -> bool:
    """'exercise sheet 7' names 'exercise sheet 7 linked data', but not 'exercise sheet 70'."""
    return sheet_name == event_name or sheet_name.startswith(f"{event_name} ")


def _reason(due: date, today: date) -> str:
    """'due today', 'due tomorrow', 'due Fri 18 Dec', or 'overdue by 3 days'."""
    days_left = (due - today).days
    if days_left < 0:
        late = -days_left
        return f"overdue by {late} day{'s' if late > 1 else ''}"
    if days_left <= 1:
        return format_due(due, today=today)
    return f"due {format_day(due)}"
