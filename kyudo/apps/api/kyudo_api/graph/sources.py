"""Where the collecting agents read their facts: the demo fixtures, through the members' modules.

Fixture mode: real GitLab and arXiv calls arrive behind the same `collect` method. A member
module that is still a placeholder raises SourceNotReady, so the agent says so and the run
goes on without it.
"""

import asyncio
import re
from collections.abc import Callable
from datetime import date, datetime, time, timedelta
from pathlib import Path
from typing import Any

from kyudo_api.agents import deadlines
from kyudo_api.agents.project_rules import select_for_meeting
from kyudo_api.config import get_settings
from kyudo_api.connectors import gitlab_client, ical_client
from kyudo_api.connectors.arxiv_client import ArxivClient, fixture_get
from kyudo_api.contracts import AgentName, Finding, Person, PlanTask
from kyudo_api.graph.deps import SourceNotReady, next_weekday
from kyudo_api.util.fixtures import load_fixture
from kyudo_api.util.format import BERLIN, WEEKDAYS, format_day

# The group's shared files in the demo story (fictional host, as in the web mocks).
DEMO_FILES_URL = "https://files.example.org/vsr-demo"
DEFAULT_KEYWORDS = ["provenance", "knowledge graph"]
DEADLINE_HORIZON_DAYS = 7
MINUTES_CONFIDENCE = 0.9  # read from free text written by people, so not quite certain

_ACTION_ITEM = re.compile(
    r"^- \[(?P<done>[ xX])\] (?P<who>[^:]+):\s*(?P<what>.+?)"
    r"(?:\s*\(due (?P<due>\d{4}-\d{2}-\d{2})\))?\s*$"
)


class FixtureSources:
    """The demo week's facts for every collecting agent."""

    def __init__(
        self, now: Callable[[], datetime], research_wait: Callable[[], None] = lambda: None
    ) -> None:
        """`now` stamps when facts were read; `research_wait` is arXiv's rate limiter."""
        self._now = now
        self._research_wait = research_wait

    async def collect(self, agent: AgentName, task: PlanTask, today: date) -> list[Finding]:
        """Return the agent's findings (the readers are blocking, so they run in a thread)."""
        readers: dict[str, Callable[[PlanTask, date], list[Finding]]] = {
            "meeting": self._minutes,
            "project": self._project,
            "research": self._research,
            "teaching": self._teaching,
            "student": self._student,
        }
        reader = readers.get(agent)
        if reader is None:
            raise ValueError(f"No source for the {agent} agent.")
        return await asyncio.to_thread(reader, task, today)

    def _minutes(self, task: PlanTask, today: date) -> list[Finding]:
        """Open action items from the last minutes written on or before today."""
        folder = get_settings().fixtures_dir / "minutes"
        written = sorted(p.stem for p in folder.glob("*.md") if date.fromisoformat(p.stem) <= today)
        if not written:
            return []
        group = load_fixture("group.yaml")
        people = {person["display_name"]: person["id"] for person in group["people"]}
        text = load_fixture(f"minutes/{written[-1]}.md")
        return open_action_items(text, written[-1], people=people, now=self._now())

    async def open_work_titles(self) -> list[str]:
        """Titles of the open issues and merge requests in the demo project's fixtures."""
        return await asyncio.to_thread(_open_work_titles)

    def _project(self, task: PlanTask, today: date) -> list[Finding]:
        """Open GitLab work that matters for the next meeting, each with its reason."""
        items = gitlab_client.load_fixture(Path("gitlab/issues.json"))
        items += gitlab_client.load_fixture(Path("gitlab/merge_requests.json"))
        return select_for_meeting(items, today=today, meeting_day=_meeting_day(today))

    def _research(self, task: PlanTask, today: date) -> list[Finding]:
        """New papers on the group's topic."""
        keywords = task.parameters.get("keywords") or DEFAULT_KEYWORDS
        client = ArxivClient(get=fixture_get, wait=self._research_wait)
        return client.search([str(keyword) for keyword in keywords])

    def _teaching(self, task: PlanTask, today: date) -> list[Finding]:
        """Course deadlines from the course file and its calendar."""
        course: dict[str, Any] = load_fixture("course.yaml")
        start = datetime.combine(today, time(), BERLIN)
        try:
            events = ical_client.read_events(
                load_fixture(course["course"]["calendar"]),
                start,
                start + timedelta(days=DEADLINE_HORIZON_DAYS),
            )
            return deadlines.course_deadlines(course, events, today, DEADLINE_HORIZON_DAYS)
        except NotImplementedError as exc:
            raise SourceNotReady("the course calendar is not connected yet") from exc

    def _student(self, task: PlanTask, today: date) -> list[Finding]:
        """Thesis milestones that are due soon or overdue."""
        try:
            return deadlines.thesis_deadlines(
                load_fixture("theses.yaml"), today, DEADLINE_HORIZON_DAYS
            )
        except NotImplementedError as exc:
            raise SourceNotReady("thesis milestones are not connected yet") from exc


def open_action_items(
    text: str, meeting_date: str, *, people: dict[str, str], now: datetime
) -> list[Finding]:
    """The minutes' unticked action items ('- [ ] Name: task (due YYYY-MM-DD)') as Findings."""
    meeting = date.fromisoformat(meeting_date)
    open_items = [
        match
        for line in text.splitlines()
        if (match := _ACTION_ITEM.match(line.strip())) and match["done"] == " "
    ]
    return [
        _action_item(number, match, meeting, meeting_date, people, now)
        for number, match in enumerate(open_items, start=1)
    ]


def _action_item(
    number: int,
    match: re.Match[str],
    meeting: date,
    meeting_date: str,
    people: dict[str, str],
    now: datetime,
) -> Finding:
    """One open action item, linked to the minutes it was agreed in."""
    who, what = match["who"].strip(), match["what"].strip()
    due = date.fromisoformat(match["due"]) if match["due"] else None
    person = people.get(who)
    return Finding(
        id=f"minutes-action-{number}",
        kind="action_item",
        title=f"{who}: {what}",
        summary=f"Open action item from the meeting on {format_day(meeting)}.",
        due=due,
        people=[person] if person else [],
        source_url=f"{DEMO_FILES_URL}/minutes/{meeting_date}.md",
        source_label=f"Minutes {format_day(meeting)}",
        agent="meeting",
        retrieved_at=now,
        confidence=MINUTES_CONFIDENCE,
        reason=f"due {format_day(due)}" if due else None,
    )


def group_people() -> list[Person]:
    """The group's people from group.yaml (fictional in the demo data)."""
    return [Person.model_validate(person) for person in load_fixture("group.yaml")["people"]]


def _meeting_day(today: date) -> date:
    """The group's next meeting day, from the weekday in group.yaml."""
    weekday = load_fixture("group.yaml")["group"]["meeting"]["weekday"]
    return next_weekday(today, WEEKDAYS.index(weekday[:3]))


def _open_work_titles() -> list[str]:
    """Open GitLab work in the fixtures, as titles ('#14 Fix SSE reconnect')."""
    items = gitlab_client.load_fixture(Path("gitlab/issues.json"))
    items += gitlab_client.load_fixture(Path("gitlab/merge_requests.json"))
    return [item.title for item in items]
