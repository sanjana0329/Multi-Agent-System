"""Worker jobs: a goal runs to the approval pause, then finishes with the human's decisions."""

from dataclasses import replace
from typing import Any, cast

from langgraph.checkpoint.memory import InMemorySaver
from rdflib import Graph

from kyudo_api.contracts import Decision
from kyudo_api.graph.build import KyudoGraph, build_graph
from kyudo_api.graph.nodes.communication import PURPOSE as EMAILS
from kyudo_api.graph.nodes.coordinator import PURPOSE as PLAN
from kyudo_api.graph.nodes.meeting import PURPOSE as AGENDA
from kyudo_api.graph.state import checkpoint_serde
from kyudo_api.kg.mapping import provenance_from_graph
from kyudo_api.services.run_events import event_publisher
from kyudo_api.services.run_jobs import (
    FAILED,
    Engine,
    execute_run,
    knowledge_graph_writer,
    resume_run,
)
from kyudo_api.services.runs import start_run, submit_decisions
from tests.graph.fakes import ScriptedSources, finding, make_deps
from tests.graph.test_build import AGENDA_ANSWER, EMAILS_ANSWER, JONAS, PLAN_ANSWER
from tests.services.fakes import MemoryEventStream, MemoryQueue, MemoryRunStore

GOAL = "Prepare Thursday's group meeting"


class World:
    """A store, a queue, a stream and an engine on one checkpoint saver."""

    def __init__(self) -> None:
        self.store, self.queue, self.stream = MemoryRunStore(), MemoryQueue(), MemoryEventStream()
        self.saver = InMemorySaver(serde=checkpoint_serde())
        sources = ScriptedSources(
            {
                "project": [finding("14", reason="due Fri 18 Dec")],
                "research": [finding("arxiv-1", "research", kind="paper")],
                "meeting": [
                    finding("minutes-action-1", "meeting", kind="action_item", people=["P2"])
                ],
            }
        )
        deps, self.recorder = make_deps(
            {PLAN: PLAN_ANSWER, AGENDA: AGENDA_ANSWER, EMAILS: EMAILS_ANSWER},
            sources=sources,
            allowed=frozenset({JONAS}),
        )
        self.deps = replace(deps, publish=event_publisher(self.store, self.stream))

    def engine(self) -> Engine:
        """A fresh graph on the same checkpoints: what a restarted worker builds."""
        return Engine(self.store, self.stream, build_graph(self.saver), self.deps)

    async def start(self) -> str:
        run = await start_run(self.store, self.queue, GOAL, group_slug="vsr-demo", max_active=2)
        return run.id


async def test_a_run_stops_at_approval_with_its_plan_draft_and_events_kept() -> None:
    world = World()
    run_id = await world.start()

    state = await execute_run(world.engine(), run_id)

    record = world.store.runs[run_id]
    assert state == record.summary.status == "awaiting_approval"
    assert record.plan is not None and record.plan.goal == GOAL
    checked = await world.store.checked_draft(run_id)
    assert checked is not None and [e.id for e in checked.emails] == ["e1", "e2"]
    messages = [event.message for event in world.store.events[run_id]]
    assert messages[0] == "Coordinator is planning the goal"
    assert "Evidence Checker removed 1 item without a source" in messages
    assert [m.seq for m in world.stream.sent if m.event] == list(range(1, len(messages) + 1))
    assert world.stream.sent[-1].event is None  # the browser's stream ends here
    assert world.recorder.sent == []


async def test_after_a_restart_the_decisions_send_only_the_approved_email_once() -> None:
    world = World()
    run_id = await world.start()
    await execute_run(world.engine(), run_id)
    decisions = [Decision(id="e1", decision="approve"), Decision(id="e2", decision="reject")]
    await submit_decisions(world.store, world.queue, run_id, decisions, group_slug="vsr-demo")

    state = await resume_run(world.engine(), run_id)  # a new worker process
    again = await resume_run(world.engine(), run_id)  # the job is retried

    assert state == "done" and again == "done"
    assert [email.id for email in world.recorder.sent] == ["e1"]
    assert world.store.sent[run_id] == ["e1"]
    assert world.store.events[run_id][-1].message == "Communication sent 1 approved e-mail"


async def test_a_retried_start_job_does_not_run_the_goal_twice() -> None:
    world = World()
    run_id = await world.start()
    await execute_run(world.engine(), run_id)
    events = len(world.store.events[run_id])

    assert await execute_run(world.engine(), run_id) == "awaiting_approval"
    assert len(world.store.events[run_id]) == events


async def test_resume_does_nothing_before_the_human_decided() -> None:
    world = World()
    run_id = await world.start()
    await execute_run(world.engine(), run_id)

    assert await resume_run(world.engine(), run_id) == "awaiting_approval"
    assert world.recorder.sent == []


class BrokenGraph:
    """A graph whose run breaks in the middle."""

    async def aget_state(self, config: Any) -> Any:
        return type("Snapshot", (), {"next": (), "values": {}})()

    def astream(self, *args: Any, **kwargs: Any) -> Any:
        raise RuntimeError("Fuseki fell over")


async def test_a_run_that_breaks_ends_with_a_clear_message() -> None:
    world = World()
    run_id = await world.start()
    engine = Engine(world.store, world.stream, cast(KyudoGraph, BrokenGraph()), world.deps)

    assert await execute_run(engine, run_id) == "failed"

    record = world.store.runs[run_id]
    assert (record.summary.status, record.error) == ("failed", FAILED)
    last = world.store.events[run_id][-1]
    assert (last.agent, last.status, last.message) == ("coordinator", "error", FAILED)
    assert world.stream.sent[-1].event is None


class FakeKnowledgeGraph:
    def __init__(self) -> None:
        self.added: list[tuple[str, Graph]] = []

    async def add_to_graph(self, graph_iri: str, graph: Graph) -> None:
        self.added.append((graph_iri, graph))


async def test_facts_are_added_to_the_runs_graph_with_their_source() -> None:
    kg = FakeKnowledgeGraph()
    fact = finding("gitlab-issue-14", title="#14 Fix SSE reconnect")

    await knowledge_graph_writer(kg)("run-3f9a1c2b7d4e", [fact])

    graph_iri, graph = kg.added[0]
    assert graph_iri == "urn:kyudo:run:run-3f9a1c2b7d4e"
    assert provenance_from_graph(graph, "gitlab-issue-14") is not None
    assert len(kg.added) == 1  # one request per agent, not per fact
