"""Deadline finder: course and thesis deadlines in the coming days, each with a one-line reason."""

from datetime import date, datetime, time, timedelta
from typing import Any

from kyudo_api.agents.deadlines import course_deadlines, thesis_deadlines
from kyudo_api.connectors.ical_client import CalendarEvent, read_events
from kyudo_api.contracts import Finding
from kyudo_api.util.fixtures import load_fixture
from kyudo_api.util.format import BERLIN

TODAY = date(2026, 12, 14)  # Monday of the demo week


def _course() -> dict[str, Any]:
    """The demo course file as the Teaching agent loads it."""
    course: dict[str, Any] = load_fixture("course.yaml")
    return course


def _course_events(today: date = TODAY, days: int = 7) -> list[CalendarEvent]:
    """The course calendar's events from today on, as the Teaching agent reads them."""
    start = datetime.combine(today, time(), BERLIN)
    return read_events(load_fixture("calendar/course.ics"), start, start + timedelta(days=days))


def _exam_registration() -> CalendarEvent:
    """A deadline that is only in the course calendar, not in course.yaml."""
    noon = datetime(2026, 12, 18, 12, 0, tzinfo=BERLIN)
    return CalendarEvent(
        uid="exam-registration@example.org",
        title="Exam registration deadline",
        start=noon,
        end=noon,
        location=None,
        source_label="Web Engineering (demo course)",
    )


def _by_title(findings: list[Finding]) -> dict[str, Finding]:
    """Findings keyed by their headline, so a test can pick the one it is about."""
    return {finding.title: finding for finding in findings}


def test_sheet_due_in_two_days_is_included_with_its_weekday() -> None:
    findings = _by_title(course_deadlines(_course(), _course_events(), TODAY))

    sheet = findings["Exercise sheet 7 - Linked Data"]
    assert sheet.due == date(2026, 12, 16)
    assert sheet.reason == "due Wed 16 Dec"
    assert sheet.kind == "deadline"
    assert sheet.agent == "teaching"


def test_open_milestone_three_days_late_says_overdue_by_three_days() -> None:
    findings = _by_title(thesis_deadlines(load_fixture("theses.yaml"), TODAY))

    outline = findings["P5: Outline"]
    assert outline.due == date(2026, 12, 11)
    assert outline.reason == "overdue by 3 days"
    assert outline.kind == "thesis_milestone"
    assert outline.agent == "student"
    assert outline.people == ["P5"]


def test_items_after_the_horizon_are_left_out() -> None:
    course = _by_title(course_deadlines(_course(), _course_events(), TODAY))
    theses = _by_title(thesis_deadlines(load_fixture("theses.yaml"), TODAY))
    next_day_only = course_deadlines(_course(), _course_events(), TODAY, horizon_days=1)

    assert "Exercise sheet 8 - SPARQL" not in course  # due Wed 13 Jan
    assert "P3: First full draft" not in theses  # due Fri 26 Feb
    assert "Exercise sheet 7 - Linked Data" not in _by_title(next_day_only)


def test_today_and_tomorrow_are_said_in_words() -> None:
    tuesday, wednesday = date(2026, 12, 15), date(2026, 12, 16)
    on_tuesday = _by_title(course_deadlines(_course(), _course_events(tuesday), tuesday))
    on_wednesday = _by_title(course_deadlines(_course(), _course_events(wednesday), wednesday))

    assert on_tuesday["Exercise sheet 7 - Linked Data"].reason == "due tomorrow"
    assert on_wednesday["Exercise sheet 7 - Linked Data"].reason == "due today"


def test_course_date_starting_on_the_last_day_of_the_window_is_included() -> None:
    findings = _by_title(course_deadlines(_course(), _course_events(), TODAY))

    winter_break = findings["No lecture - winter break"]
    assert winter_break.kind == "event"
    assert winter_break.due == date(2026, 12, 21)
    assert winter_break.reason == "Mon 21 Dec – Sun 3 Jan"


def test_deadline_only_in_the_calendar_is_found_but_lectures_are_not() -> None:
    events = [*_course_events(), _exam_registration()]

    findings = _by_title(course_deadlines(_course(), events, TODAY))

    found = findings["Exam registration deadline"]
    assert found.kind == "deadline"
    assert found.due == date(2026, 12, 18)
    assert found.reason == "due Fri 18 Dec"
    assert found.source_label == "Web Engineering (demo course)"
    assert "Web Engineering lecture" not in findings  # Tue 15 Dec, a lecture is no deadline


def test_demo_week_course_shows_sheet_seven_once_and_the_winter_break() -> None:
    findings = course_deadlines(_course(), _course_events(), TODAY)

    # Sheet 7 is in course.yaml and in the calendar: one deadline, not two.
    # Sheet 6 closed on Wed 9 Dec: nobody owes anything for it any more.
    assert [(finding.title, finding.reason) for finding in findings] == [
        ("Exercise sheet 7 - Linked Data", "due Wed 16 Dec"),
        ("No lecture - winter break", "Mon 21 Dec – Sun 3 Jan"),
    ]


def test_demo_week_theses_show_open_milestones_most_urgent_first() -> None:
    findings = thesis_deadlines(load_fixture("theses.yaml"), TODAY)

    # P5's registration (20 Nov) is done, so it is not news.
    assert [(finding.title, finding.reason, finding.people) for finding in findings] == [
        ("P5: Outline", "overdue by 3 days", ["P5"]),
        ("P3: Abstract", "due Fri 18 Dec", ["P3"]),
    ]


def test_overdue_work_stays_visible_for_fourteen_days() -> None:
    late = {"1 day": 1, "14 days": 14, "15 days": 15}
    theses = {
        "source_label": "theses.yaml",
        "source_url": "https://files.example.org/vsr-demo/theses.yaml",
        "theses": [
            {
                "id": "thesis-p4",
                "student": "P4",
                "milestones": [
                    {"id": f"m-{days}", "title": name, "due": TODAY - timedelta(days=days)}
                    for name, days in late.items()
                ],
            }
        ],
    }

    reasons = {f.title: f.reason for f in thesis_deadlines(theses, TODAY)}

    assert reasons == {"P4: 14 days": "overdue by 14 days", "P4: 1 day": "overdue by 1 day"}


def test_every_finding_points_at_the_file_or_calendar_it_came_from() -> None:
    events = [*_course_events(), _exam_registration()]
    course = _by_title(course_deadlines(_course(), events, TODAY))
    theses = _by_title(thesis_deadlines(load_fixture("theses.yaml"), TODAY))

    assert course["Exercise sheet 7 - Linked Data"].source_url == (
        "https://teaching.example.org/web-eng-demo"
    )
    assert course["Exam registration deadline"].source_url == (
        "https://files.example.org/vsr-demo/calendar/course.ics"
    )
    assert theses["P3: Abstract"].source_url == "https://files.example.org/vsr-demo/theses.yaml"


def test_summaries_say_whose_work_is_due_and_when() -> None:
    theses = _by_title(thesis_deadlines(load_fixture("theses.yaml"), TODAY))
    course = _by_title(course_deadlines(_course(), _course_events(), TODAY))

    assert theses["P3: Abstract"].summary == (
        "Abstract for P3's master thesis 'Provenance badges for research dashboards'"
        " is due Fri 18 Dec."
    )
    assert theses["P5: Outline"].summary == (
        "Outline for P5's bachelor thesis 'Recurring calendar events in knowledge graphs'"
        " was due Fri 11 Dec."
    )
    assert course["Exercise sheet 7 - Linked Data"].summary == (
        "Exercise sheet 7 - Linked Data is due Wed 16 Dec, 23:59."
    )
