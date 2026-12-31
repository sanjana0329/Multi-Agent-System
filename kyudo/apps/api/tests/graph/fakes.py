"""Test doubles for the graph: a scripted LLM, a recording mailer and event list, the demo group."""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from datetime import UTC, date, datetime

from langgraph.runtime import Runtime

from kyudo_api.config import Settings
from kyudo_api.contracts import (
    AgentName,
    EmailDraft,
    Finding,
    IssueDraft,
    Person,
    PlanTask,
    RunEvent,
)
from kyudo_api.graph.deps import AgentSources, CreatedIssue, EngineDeps, OutgoingEmail
from kyudo_api.graph.sources import group_people
from kyudo_api.llm.fake import Answer, FakeBackend
from kyudo_api.llm.masking import people_masker
from kyudo_api.llm.router import build_router

# Mon 14 Dec 2026, 09:30 in Berlin: the demo week the fixtures are built around.
MONDAY_MORNING = datetime(2026, 12, 14, 8, 30, tzinfo=UTC)
RUN_ID = "run-test"


def demo_people() -> list[Person]:
    """The five fictional people of the demo group."""
    return group_people()


def finding(fact_id: str, agent: AgentName = "project", **fields: object) -> Finding:
    """A sourced finding for tests."""
    values: dict[str, object] = {
        "id": fact_id,
        "kind": "issue",
        "title": f"Fact {fact_id}",
        "summary": "A fact for tests.",
        "source_url": f"https://gitlab.example.org/vsr-demo/kyudo-demo/-/issues/{fact_id}",
        "source_label": f"GitLab {fact_id}",
        "agent": agent,
        "retrieved_at": MONDAY_MORNING,
        "confidence": 1.0,
    }
    values.update(fields)
    return Finding.model_validate(values)


class ScriptedSources:
    """Sources that answer from a dict, or raise what the dict holds for an agent."""

    def __init__(
        self,
        by_agent: Mapping[str, list[Finding] | Exception],
        open_work: list[str] | Exception | None = None,
    ) -> None:
        """Keep the scripted answers and the open GitLab titles (or the error to raise)."""
        self._by_agent = by_agent
        self._open_work = open_work if open_work is not None else []
        self.asked: list[str] = []

    async def collect(self, agent: AgentName, task: PlanTask, today: date) -> list[Finding]:
        """Return or raise the scripted answer for the agent."""
        self.asked.append(agent)
        answer = self._by_agent.get(agent, [])
        if isinstance(answer, Exception):
            raise answer
        return answer

    async def open_work_titles(self) -> list[str]:
        """Return or raise the scripted open GitLab titles."""
        if isinstance(self._open_work, Exception):
            raise self._open_work
        return self._open_work


@dataclass
class Recorder:
    """What a run did to the outside world."""

    backend: FakeBackend
    events: list[RunEvent] = field(default_factory=list)
    stored: list[Finding] = field(default_factory=list)
    outgoing: list[OutgoingEmail] = field(default_factory=list)
    created: list[tuple[str, IssueDraft]] = field(default_factory=list)
    tracker_ready: bool = True
    tracker_error: Exception | None = None

    async def publish(self, event: RunEvent) -> None:
        """Keep the event."""
        self.events.append(event)

    async def store(self, run_id: str, findings: list[Finding]) -> None:
        """Keep the stored findings."""
        self.stored.extend(findings)

    async def send(self, outgoing: OutgoingEmail) -> None:
        """Keep the sent e-mail with its sources."""
        self.outgoing.append(outgoing)

    async def create(self, run_id: str, issue: IssueDraft) -> CreatedIssue | None:
        """Keep the created issue; numbers start at #31, like the next issue in the demo project."""
        if self.tracker_error is not None:
            raise self.tracker_error
        if not self.tracker_ready:
            return None
        self.created.append((run_id, issue))
        number = 30 + len(self.created)
        return CreatedIssue(
            number, f"https://gitlab.example.org/vsr-demo/kyudo-demo/-/issues/{number}"
        )

    @property
    def sent(self) -> list[EmailDraft]:
        """The e-mails as they were sent."""
        return [item.email for item in self.outgoing]

    def messages(self, agent: str) -> list[str]:
        """The status lines one agent published, in order."""
        return [event.message for event in self.events if event.agent == agent]


def make_deps(
    answers: Mapping[str, Answer | Sequence[Answer]] | None = None,
    *,
    sources: AgentSources | None = None,
    allowed: frozenset[str] = frozenset(),
    masked: bool = False,
) -> tuple[EngineDeps, Recorder]:
    """Engine dependencies with a scripted fake LLM; `masked` adds the real pseudonymiser."""
    backend = FakeBackend(answers)
    recorder = Recorder(backend)
    masker = people_masker(demo_people()) if masked else None
    llm = build_router(Settings(_env_file=None, llm_mode="fake"), backend=backend, masker=masker)
    deps = EngineDeps(
        llm=llm,
        sources=sources or ScriptedSources({}),
        people=demo_people(),
        publish=recorder.publish,
        store_findings=recorder.store,
        mailer=recorder,
        issue_tracker=recorder,
        clock=lambda: MONDAY_MORNING,
        allowed_recipients=allowed,
    )
    return deps, recorder


def runtime(deps: EngineDeps) -> Runtime[EngineDeps]:
    """The runtime a node receives from the graph."""
    return Runtime(context=deps)
