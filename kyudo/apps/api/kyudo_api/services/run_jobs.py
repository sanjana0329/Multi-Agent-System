"""Worker jobs: take a run through the agent graph until it waits for approval, then
finish it with the human's decisions.

Both jobs are safe to repeat: the graph's checkpoints say where the run stands, so a job
that is retried after a crash continues from the last finished step and never sends an
e-mail twice. Any failure ends the run with a clear message instead of leaving it hanging.
"""

import logging
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any, Protocol

from arq.connections import ArqRedis
from langchain_core.runnables import RunnableConfig
from langgraph.types import Command
from rdflib import Graph

from kyudo_api.contracts import Finding, RunState
from kyudo_api.graph.build import KyudoGraph
from kyudo_api.graph.deps import EngineDeps
from kyudo_api.graph.events import report
from kyudo_api.graph.state import KyudoState
from kyudo_api.kg.mapping import finding_to_graph
from kyudo_api.kg.store import run_graph_iri
from kyudo_api.services.run_events import EventStream
from kyudo_api.services.runs import Job, RunStore

log = logging.getLogger("kyudo.jobs")

FAILED = "Kyudo stopped this run because something went wrong. Please start it again."


@dataclass(frozen=True)
class Engine:
    """Everything a job needs: where runs are kept, the live stream, the graph and its deps."""

    store: RunStore
    stream: EventStream
    graph: KyudoGraph
    deps: EngineDeps


async def execute_run(engine: Engine, run_id: str) -> RunState | None:
    """Run a queued goal until it waits for approval (or continue it after a crash)."""
    record = await engine.store.get(run_id)
    if record is None:
        log.warning("run_missing %s", run_id)
        return None
    if record.summary.status not in ("queued", "running"):
        return record.summary.status  # already further along: nothing to do
    snapshot = await engine.graph.aget_state(_config(run_id))
    start: KyudoState = {
        "run_id": run_id,
        "goal": record.summary.goal,
        "group_id": record.group_slug,
        "findings": [],
        "errors": [],
    }
    await engine.store.set_status(run_id, "running")
    return await _drive(engine, run_id, None if snapshot.next else start)


async def resume_run(engine: Engine, run_id: str) -> RunState | None:
    """Finish a run with the stored decisions: send what was approved, nothing else."""
    record = await engine.store.get(run_id)
    if record is None:
        log.warning("run_missing %s", run_id)
        return None
    if record.summary.status != "running":
        return record.summary.status  # not decided yet, or already finished
    snapshot = await engine.graph.aget_state(_config(run_id))
    if snapshot.next == ("approval",):
        decisions = [d.model_dump() for d in await engine.store.decisions(run_id)]
        return await _drive(engine, run_id, Command(resume=decisions))
    return await _drive(engine, run_id, None if snapshot.next else _NOTHING_LEFT)


_NOTHING_LEFT = object()  # the graph already finished; only the bookkeeping is missing


async def _drive(engine: Engine, run_id: str, graph_input: Any) -> RunState:
    """Run the graph from `graph_input` and record where it stopped."""
    config = _config(run_id)
    try:
        if graph_input is not _NOTHING_LEFT:
            async for update in engine.graph.astream(
                graph_input, config, context=engine.deps, stream_mode="updates"
            ):
                plan = update.get("coordinator", {}).get("plan")
                if plan is not None:
                    await engine.store.save_plan(run_id, plan)
        snapshot = await engine.graph.aget_state(config)
    except Exception as error:
        log.exception("run_failed %s %s", run_id, type(error).__name__)
        await engine.store.set_status(run_id, "failed", error=FAILED)
        await report(engine.deps, run_id, "coordinator", "error", FAILED)
        await engine.stream.end(run_id)
        return "failed"
    values = snapshot.values
    if snapshot.next == ("approval",):
        await engine.store.save_draft(run_id, values["draft"], values["checked_draft"])
        state: RunState = "awaiting_approval"
    else:
        await engine.store.mark_sent(run_id, values.get("sent", []))
        state = "done"
    await engine.store.set_status(run_id, state)
    await engine.stream.end(run_id)
    return state


def _config(run_id: str) -> RunnableConfig:
    return {"configurable": {"thread_id": run_id}}


class ArqQueue:
    """JobQueue on arq: the job id is fixed per run, so queuing it twice runs it once."""

    def __init__(self, redis: ArqRedis) -> None:
        """Use the arq connection opened at start-up."""
        self._redis = redis

    async def enqueue(self, job: Job, run_id: str) -> None:
        """Queue one job for the worker."""
        await self._redis.enqueue_job(job, run_id, _job_id=f"{job}:{run_id}")


class KnowledgeGraph(Protocol):
    """The part of the Fuseki store the jobs use."""

    async def add_to_graph(self, graph_iri: str, graph: Graph) -> None:
        """Add triples to one named graph."""
        ...


def knowledge_graph_writer(
    kg: KnowledgeGraph,
) -> Callable[[str, list[Finding]], Awaitable[None]]:
    """The engine's `store_findings`: one agent's facts go into the run's graph at once."""

    async def store(run_id: str, findings: list[Finding]) -> None:
        if not findings:
            return
        graph = Graph()
        for finding in findings:
            graph += finding_to_graph(finding, run_id)
        await kg.add_to_graph(run_graph_iri(run_id), graph)

    return store
