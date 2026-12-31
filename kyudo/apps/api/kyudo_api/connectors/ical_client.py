# Owner: M05 Khushal · Phase 1
"""Calendar reader with recurring events."""

from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from typing import Any

import recurring_ical_events
from icalendar import Calendar

from kyudo_api.contracts import Finding
from kyudo_api.util.format import BERLIN, berlin_date, format_day, format_day_time


@dataclass(frozen=True)
class CalendarEvent:
    """One calendar event occurrence in Europe/Berlin time."""

    uid: str
    title: str
    start: datetime
    end: datetime
    location: str | None
    source_label: str


def read_events(ics_text: str, start: datetime, end: datetime) -> list[CalendarEvent]:
    """Return events between start and end, recurring events expanded."""
    calendar = Calendar.from_ical(ics_text)
    calendar_name = str(calendar.get("X-WR-CALNAME") or "Calendar")
    occurrences = recurring_ical_events.of(calendar).between(start, end)
    events = [_event(occurrence, calendar_name) for occurrence in occurrences]
    return sorted(events, key=lambda event: event.start)


def _event(occurrence: Any, calendar_name: str) -> CalendarEvent:
    """One expanded VEVENT occurrence as a CalendarEvent in Berlin time."""
    location = occurrence.get("LOCATION")
    return CalendarEvent(
        uid=str(occurrence.get("UID")),
        title=str(occurrence.get("SUMMARY") or "").strip() or "(no title)",
        start=_berlin_moment(occurrence.decoded("DTSTART")),
        end=_berlin_moment(occurrence.decoded("DTEND")),
        location=str(location) if location else None,
        source_label=calendar_name,
    )


def _berlin_moment(value: date | datetime) -> datetime:
    """A calendar time in Berlin; floating times and all-day dates are Berlin wall-clock."""
    if isinstance(value, datetime):
        if value.tzinfo is None:
            return value.replace(tzinfo=BERLIN)
        return value.astimezone(BERLIN)
    return datetime.combine(value, time(), BERLIN)


def events_to_findings(events: list[CalendarEvent], agent: str, source_url: str) -> list[Finding]:
    """Turn calendar events into event Findings."""
    retrieved_at = datetime.now(UTC)
    return [_finding(event, agent, source_url, retrieved_at) for event in events]


def _finding(event: CalendarEvent, agent: str, source_url: str, retrieved_at: datetime) -> Finding:
    """One event as a Finding, e.g. reason 'Thu 17 Dec, 10:00 · Room 1/B201'."""
    day = berlin_date(event.start)
    return Finding(
        id=f"calendar-{event.uid.split('@')[0]}-{day.isoformat()}",
        kind="event",
        title=event.title,
        summary=f"{event.title} {_period_text(event)}{_place_text(event.location)}.",
        due=day,
        source_url=source_url,
        source_label=event.source_label,
        agent=agent,
        retrieved_at=retrieved_at,
        confidence=1.0,
        reason=" · ".join(part for part in (_when_text(event), event.location) if part),
    )


def _when_text(event: CalendarEvent) -> str:
    """When it starts, for the reason: 'Thu 17 Dec, 10:00' or 'Mon 21 Dec – Sun 3 Jan'."""
    if not _is_all_day(event):
        return format_day_time(event.start)
    first, last = _all_day_span(event)
    return format_day(first) if first == last else f"{format_day(first)} – {format_day(last)}"


def _period_text(event: CalendarEvent) -> str:
    """The whole period, for the summary: 'on Thu 17 Dec, 10:00–11:00'."""
    if event.end <= event.start:
        return f"on {format_day_time(event.start)}"
    if not _is_all_day(event):
        return f"on {format_day_time(event.start)}–{event.end:%H:%M}"
    first, last = _all_day_span(event)
    return (
        f"on {format_day(first)}"
        if first == last
        else f"from {format_day(first)} to {format_day(last)}"
    )


def _is_all_day(event: CalendarEvent) -> bool:
    """All-day events run from one Berlin midnight to a later one."""
    return event.end > event.start and event.start.time() == event.end.time() == time()


def _all_day_span(event: CalendarEvent) -> tuple[date, date]:
    """First and last day of an all-day event (the calendar's end day is the day after)."""
    return berlin_date(event.start), berlin_date(event.end) - timedelta(days=1)


def _place_text(location: str | None) -> str:
    """' in Room 1/B201', or '' when the event has no location."""
    return f" in {location}" if location else ""
