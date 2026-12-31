"""Calendar reader: .ics text becomes Berlin-time events, recurring events expanded."""

from datetime import UTC, date, datetime, timedelta

from kyudo_api.connectors.ical_client import CalendarEvent, events_to_findings, read_events
from kyudo_api.util.fixtures import load_fixture
from kyudo_api.util.format import BERLIN

GROUP_CALENDAR_URL = "https://calendar.example.org/demo-group.ics"
COURSE_CALENDAR_URL = "https://calendar.example.org/web-engineering.ics"


def _berlin(year: int, month: int, day: int, hour: int = 0, minute: int = 0) -> datetime:
    """A Berlin wall-clock moment, the way people read the calendar."""
    return datetime(year, month, day, hour, minute, tzinfo=BERLIN)


def test_weekly_thursday_meeting_appears_once_per_week_in_three_weeks() -> None:
    group_ics: str = load_fixture("calendar/group.ics")

    events = read_events(group_ics, _berlin(2026, 11, 30), _berlin(2026, 12, 21))

    meetings = [event for event in events if event.title == "Group meeting"]
    assert [meeting.start for meeting in meetings] == [
        _berlin(2026, 12, 3, 10),
        _berlin(2026, 12, 10, 10),
        _berlin(2026, 12, 17, 10),
    ]
    assert meetings[0].end == _berlin(2026, 12, 3, 11)
    assert meetings[0].location == "Room 1/B201"
    assert meetings[0].uid == "group-weekly-meeting@example.org"
    assert meetings[0].source_label == "Demo group"


def test_event_exactly_on_the_window_edges_is_included() -> None:
    group_ics: str = load_fixture("calendar/group.ics")
    meeting_start, meeting_end = _berlin(2026, 12, 17, 10), _berlin(2026, 12, 17, 11)

    starts_on_window_start = read_events(group_ics, meeting_start, _berlin(2026, 12, 18))
    ends_on_window_end = read_events(group_ics, _berlin(2026, 12, 17), meeting_end)

    assert [event.start for event in starts_on_window_start] == [meeting_start]
    assert [event.start for event in ends_on_window_end] == [meeting_start]


def test_all_day_event_runs_from_berlin_midnight_to_midnight() -> None:
    group_ics: str = load_fixture("calendar/group.ics")

    events = read_events(group_ics, _berlin(2026, 12, 21), _berlin(2026, 12, 22))

    [winter_break] = events
    assert winter_break.title == "Winter break - no group meeting expected"
    assert winter_break.start == _berlin(2026, 12, 21)
    assert winter_break.end == _berlin(2027, 1, 4)
    assert winter_break.location is None


def test_times_stay_berlin_wall_clock_across_the_switch_to_winter_time() -> None:
    group_ics: str = load_fixture("calendar/group.ics")
    # Clocks go back on Sun 25 Oct 2026; the window is given in UTC on purpose.
    window_start = datetime(2026, 10, 21, tzinfo=UTC)
    window_end = datetime(2026, 10, 31, tzinfo=UTC)

    events = read_events(group_ics, window_start, window_end)

    summer_meeting, winter_meeting = events
    assert summer_meeting.start == _berlin(2026, 10, 22, 10)
    assert winter_meeting.start == _berlin(2026, 10, 29, 10)
    assert summer_meeting.start.tzinfo == BERLIN
    assert winter_meeting.start.tzinfo == BERLIN
    assert (summer_meeting.start.hour, winter_meeting.start.hour) == (10, 10)
    assert summer_meeting.start.utcoffset() == timedelta(hours=2)
    assert winter_meeting.start.utcoffset() == timedelta(hours=1)


def test_meeting_becomes_a_sourced_event_finding_with_a_human_reason() -> None:
    meeting = CalendarEvent(
        uid="group-weekly-meeting@example.org",
        title="Group meeting",
        start=_berlin(2026, 12, 17, 10),
        end=_berlin(2026, 12, 17, 11),
        location="Room 1/B201",
        source_label="Demo group",
    )

    [finding] = events_to_findings([meeting], "meeting", GROUP_CALENDAR_URL)

    assert finding.id == "calendar-group-weekly-meeting-2026-12-17"
    assert finding.kind == "event"
    assert finding.title == "Group meeting"
    assert finding.summary == "Group meeting on Thu 17 Dec, 10:00–11:00 in Room 1/B201."
    assert finding.due == date(2026, 12, 17)
    assert finding.reason == "Thu 17 Dec, 10:00 · Room 1/B201"
    assert finding.source_url == GROUP_CALENDAR_URL
    assert finding.source_label == "Demo group"
    assert finding.agent == "meeting"
    assert finding.confidence == 1.0
    assert finding.retrieved_at.utcoffset() is not None


def test_all_day_event_finding_shows_days_not_midnight() -> None:
    group_ics: str = load_fixture("calendar/group.ics")
    events = read_events(group_ics, _berlin(2026, 12, 21), _berlin(2026, 12, 22))

    [finding] = events_to_findings(events, "meeting", GROUP_CALENDAR_URL)

    assert finding.reason == "Mon 21 Dec – Sun 3 Jan"
    assert finding.summary == (
        "Winter break - no group meeting expected from Mon 21 Dec to Sun 3 Jan."
    )
    assert finding.due == date(2026, 12, 21)


def test_demo_week_gives_the_thursday_meeting_and_the_exercise_sheet_deadline() -> None:
    week_start, week_end = _berlin(2026, 12, 14), _berlin(2026, 12, 21)
    group = read_events(load_fixture("calendar/group.ics"), week_start, week_end)
    course = read_events(load_fixture("calendar/course.ics"), week_start, week_end)

    group_findings = events_to_findings(group, "meeting", GROUP_CALENDAR_URL)
    course_findings = events_to_findings(course, "teaching", COURSE_CALENDAR_URL)

    assert [(f.title, f.reason) for f in group_findings] == [
        ("Paper writing sprint", "Tue 15 Dec, 14:00 · Room 1/B205"),
        ("Group meeting", "Thu 17 Dec, 10:00 · Room 1/B201"),
    ]
    assert [(f.title, f.reason) for f in course_findings] == [
        ("Web Engineering lecture", "Tue 15 Dec, 14:00 · Room 2/N115"),
        ("Exercise sheet 7 due", "Wed 16 Dec, 23:59"),
    ]
    deadline = course_findings[1]
    assert deadline.summary == "Exercise sheet 7 due on Wed 16 Dec, 23:59."
    assert deadline.due == date(2026, 12, 16)
    assert deadline.source_label == "Web Engineering (demo course)"


def test_bare_event_without_title_end_or_calendar_name_is_still_readable() -> None:
    bare_ics = "\r\n".join(
        [
            "BEGIN:VCALENDAR",
            "VERSION:2.0",
            "PRODID:-//Kyudo//Test//EN",
            "BEGIN:VEVENT",
            "UID:bare-event@example.org",
            "DTSTAMP:20261201T080000Z",
            "DTSTART:20261217T090000Z",
            "END:VEVENT",
            "END:VCALENDAR",
        ]
    )

    [event] = read_events(bare_ics, _berlin(2026, 12, 14), _berlin(2026, 12, 21))

    assert event.title == "(no title)"
    assert event.start == event.end == _berlin(2026, 12, 17, 10)
    assert event.location is None
    assert event.source_label == "Calendar"


def test_floating_time_without_a_zone_is_read_as_berlin_wall_clock() -> None:
    floating_ics = "\r\n".join(
        [
            "BEGIN:VCALENDAR",
            "VERSION:2.0",
            "PRODID:-//Kyudo//Test//EN",
            "BEGIN:VEVENT",
            "UID:floating-event@example.org",
            "DTSTAMP:20261201T080000Z",
            "DTSTART:20261217T100000",
            "DTEND:20261217T110000",
            "SUMMARY:Reading group",
            "END:VEVENT",
            "END:VCALENDAR",
        ]
    )

    [event] = read_events(floating_ics, _berlin(2026, 12, 14), _berlin(2026, 12, 21))

    assert event.start == _berlin(2026, 12, 17, 10)
    assert event.end == _berlin(2026, 12, 17, 11)
    assert event.start.tzinfo == BERLIN
