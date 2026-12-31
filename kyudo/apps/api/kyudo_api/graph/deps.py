"""Everything the graph steps need from outside, handed in per run (LangGraph runtime context).

Tests pass fakes; the worker passes the real LLM router, sources, event publisher and mailer.
Nothing in the graph opens a network connection or reads the clock by itself.
"""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Protocol

from pydantic import BaseModel

from kyudo_api.contracts import (
    AgentName,
    EmailDraft,
    Finding,
    IssueDraft,
    Person,
    PlanTask,
    RunEvent,
)
from kyudo_api.llm.router import ChatMessage, Tier
from kyudo_api.util.format import berlin_date

THURSDAY = 3


class StructuredLlm(Protocol):
    """The one LLM call the graph makes: an answer that fits a schema (the router fits)."""

    async def complete_structured[T: BaseModel](
        self,
        messages: list[ChatMessage],
        schema: type[T],
        *,
        purpose: str,
        run_id: str | None,
        tier: Tier = "fast",
    ) -> T:
        """Answer as a validated instance of `schema`."""
        ...


class AgentSources(Protocol):
    """Where the collecting agents read their facts."""

    async def collect(self, agent: AgentName, task: PlanTask, today: date) -> list[Finding]:
        """Return the agent's findings for one task."""
        ...

    async def open_work_titles(self) -> list[str]:
        """Titles of every open GitLab issue and merge request (to avoid proposing duplicates)."""
        ...


@dataclass(frozen=True)
class OutgoingEmail:
    """One approved e-mail as it leaves Kyudo, with the facts it rests on."""

    run_id: str
    email: EmailDraft
    sources: list[Finding]


class Mailer(Protocol):
    """Sends one approved e-mail."""

    async def send(self, outgoing: OutgoingEmail) -> None:
        """Send the e-mail as it is, naming its sources."""
        ...


@dataclass(frozen=True)
class CreatedIssue:
    """An issue as it exists in GitLab after approval."""

    number: int
    url: str


class IssueTracker(Protocol):
    """Creates one approved issue in the GitLab demo project."""

    async def create(self, run_id: str, issue: IssueDraft) -> CreatedIssue | None:
        """Create the issue once (asked again, return the same one); None if not set up."""
        ...


class SourceNotReady(Exception):  # noqa: N818 - reads as a state, like LlmUnavailable
    """The module behind a source is not built yet; the agent says so and the run goes on."""


@dataclass(frozen=True)
class EngineDeps:
    """One run's connections to the outside world."""

    llm: StructuredLlm
    sources: AgentSources
    people: list[Person]
    publish: Callable[[RunEvent], Awaitable[None]]
    store_findings: Callable[[str, list[Finding]], Awaitable[None]]
    mailer: Mailer
    issue_tracker: IssueTracker
    clock: Callable[[], datetime]
    allowed_recipients: frozenset[str] = frozenset()
    meeting_weekday: int = THURSDAY

    def today(self) -> date:
        """Today's date in Berlin."""
        return berlin_date(self.clock())

    def person_id(self, value: str | None) -> str | None:
        """The person id for an id ("P2") or a name exactly as in the group ("Jonas Becker").

        The LLM answers with ids, but the pseudonymiser gives them back as names, so both
        forms arrive here. Anyone else gives None.
        """
        for person in self.people:
            if value in (person.id, person.display_name):
                return person.id
        return None

    def meeting_day(self) -> date:
        """The next group meeting: today if it is meeting day, otherwise the next one."""
        return next_weekday(self.today(), self.meeting_weekday)


def next_weekday(today: date, weekday: int) -> date:
    """Today if it is that weekday (Mon = 0), otherwise the next one."""
    return today + timedelta(days=(weekday - today.weekday()) % 7)
