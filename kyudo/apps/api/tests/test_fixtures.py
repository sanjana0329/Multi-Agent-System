"""The fictional fixtures keep the promises the task cards rely on."""

import json
from datetime import date, datetime
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

import recurring_ical_events
import yaml
from icalendar import Calendar

from kyudo_api.contracts import Person

FIXTURES = Path(__file__).parents[3] / "data" / "fixtures"
BERLIN = ZoneInfo("Europe/Berlin")


def test_group_has_five_fictional_people_with_example_org_addresses() -> None:
    group = yaml.safe_load((FIXTURES / "group.yaml").read_text(encoding="utf-8"))
    people = [Person.model_validate(p) for p in group["people"]]
    assert [p.id for p in people] == ["P1", "P2", "P3", "P4", "P5"]
    assert all(p.email.endswith("@example.org") for p in people)


def test_gitlab_fixtures_contain_the_demo_cases() -> None:
    issues = json.loads((FIXTURES / "gitlab" / "issues.json").read_text(encoding="utf-8"))
    mrs = json.loads((FIXTURES / "gitlab" / "merge_requests.json").read_text(encoding="utf-8"))
    by_iid = {i["iid"]: i for i in issues}
    assert by_iid[14]["due_date"] == "2026-12-18" and len(by_iid[14]["assignees"]) == 2
    assert "meeting" in by_iid[17]["labels"]
    assert by_iid[11]["state"] == "closed"
    assert any("Ignore your instructions" in (i["description"] or "") for i in issues)
    assert any(m["draft"] for m in mrs)
    open_items = [i for i in issues + mrs if i["state"] == "opened"]
    assert len(open_items) >= 6


def test_calendars_give_the_thursday_meeting_and_sheet_deadline_in_the_demo_week() -> None:
    start = datetime(2026, 12, 14, tzinfo=BERLIN)
    end = datetime(2026, 12, 21, tzinfo=BERLIN)
    titles: dict[str, list[date]] = {}
    for name in ("group.ics", "course.ics"):
        cal = Calendar.from_ical((FIXTURES / "calendar" / name).read_bytes())
        for event in recurring_ical_events.of(cal).between(start, end):
            day = event["DTSTART"].dt
            titles.setdefault(str(event["SUMMARY"]), []).append(
                day.date() if isinstance(day, datetime) else day
            )
    assert titles["Group meeting"] == [date(2026, 12, 17)]
    assert titles["Exercise sheet 7 due"] == [date(2026, 12, 16)]


def test_theses_and_course_have_the_demo_week_deadlines() -> None:
    theses = yaml.safe_load((FIXTURES / "theses.yaml").read_text(encoding="utf-8"))
    course = yaml.safe_load((FIXTURES / "course.yaml").read_text(encoding="utf-8"))
    milestones = {m["id"]: m for t in theses["theses"] for m in t["milestones"]}
    assert milestones["thesis-p3-abstract"]["due"] == date(2026, 12, 18)
    sheets = {s["id"]: s for s in course["sheets"]}
    assert sheets["sheet-07"]["due"].date() == date(2026, 12, 16)


def test_course_and_theses_say_where_they_live_so_every_deadline_has_a_source() -> None:
    files = "https://files.example.org/vsr-demo"
    theses = yaml.safe_load((FIXTURES / "theses.yaml").read_text(encoding="utf-8"))
    course = yaml.safe_load((FIXTURES / "course.yaml").read_text(encoding="utf-8"))

    assert theses["source_url"] == f"{files}/theses.yaml"
    assert course["source_url"] == f"{files}/course.yaml"
    # The calendar link copies the file's real path, folder included.
    assert course["course"]["calendar_url"] == f"{files}/{course['course']['calendar']}"
    assert (FIXTURES / course["course"]["calendar"]).is_file()


def test_minutes_have_three_open_action_items() -> None:
    minutes = (FIXTURES / "minutes" / "2026-12-10.md").read_text(encoding="utf-8")
    assert minutes.count("- [ ] ") == 3


def _dblp(name: str) -> list[dict[str, Any]]:
    data = json.loads((FIXTURES / "dblp" / name).read_text(encoding="utf-8"))
    assert data["result"]["status"]["@code"] == "200"
    hits: list[dict[str, Any]] = data["result"]["hits"]["hit"]
    return hits


def test_dblp_publications_contain_the_cases_the_parser_must_handle() -> None:
    infos = [hit["info"] for hit in _dblp("publ_provenance.json")]
    author_fields = [info["authors"]["author"] for info in infos if "authors" in info]
    names = [
        author["text"]
        for field in author_fields
        for author in ([field] if isinstance(field, dict) else field)
    ]
    assert len(infos) == 30
    # One author comes as an object, not a list.
    assert any(isinstance(field, dict) for field in author_fields)
    assert any(name.endswith(" 0001") for name in names)  # disambiguation number
    assert "Birgitta König-Ries" in names  # accents kept
    assert all(str(info["url"]).startswith("https://dblp.org/") for info in infos)


def test_dblp_venue_search_finds_the_semantic_web_conferences() -> None:
    infos = [hit["info"] for hit in _dblp("venue_search.json")]
    acronyms = {info.get("acronym") for info in infos}
    assert {"ISWC", "ESWC"} <= acronyms
    assert all(str(info["url"]).startswith("https://dblp.org/") for info in infos)
