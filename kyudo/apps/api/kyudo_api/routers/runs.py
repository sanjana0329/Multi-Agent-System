"""Runs over HTTP: start a goal, watch it live, read its draft, decide.

The rules are in services/runs.py; here are only the doors. Every route needs a signed-in
person and only reaches runs of that person's group. Every refusal comes back as
{"detail": "<plain sentence>"}, which the web app shows as it is.
"""

from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Header, Path, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from kyudo_api.config import Settings, get_settings
from kyudo_api.contracts import (
    Decision,
    DecisionResult,
    Draft,
    GraphElements,
    LlmPanel,
    Provenance,
    RunDetail,
    RunState,
    RunSummary,
)
from kyudo_api.kg.store import SAFE_ID
from kyudo_api.routers.auth import SignedIn
from kyudo_api.services import llm_panel, runs, why
from kyudo_api.services.llm_panel import LlmCallLog, VsrSetting
from kyudo_api.services.run_events import EventStream, sse_messages
from kyudo_api.services.runs import JobQueue, RunStore
from kyudo_api.services.why import RunGraphs

router = APIRouter(prefix="/api/runs", tags=["runs"])

RECENT = 20
RunId = Annotated[str, Path(pattern=r"^[A-Za-z0-9-]{1,40}$")]
ItemId = Annotated[str, Path(pattern=r"^[A-Za-z0-9_-]{1,40}$")]
# Fact ids as the knowledge graph stores them, e.g. "arxiv-2412.01234v1" (dots allowed).
FactId = Annotated[str, Path(pattern=rf"^{SAFE_ID.pattern}$")]


class GoalIn(BaseModel):
    """What the user typed on the goal page."""

    goal: str = Field(max_length=2000)


class DecisionsIn(BaseModel):
    """The human's decisions on one draft."""

    decisions: list[Decision] = Field(max_length=100)


def get_run_store(request: Request) -> RunStore:
    """The run store opened at start-up."""
    store: RunStore = request.app.state.run_store
    return store


def get_job_queue(request: Request) -> JobQueue:
    """The worker's queue opened at start-up."""
    queue: JobQueue = request.app.state.job_queue
    return queue


def get_event_stream(request: Request) -> EventStream:
    """The live event stream opened at start-up."""
    stream: EventStream = request.app.state.event_stream
    return stream


def get_run_graphs(request: Request) -> RunGraphs:
    """The knowledge graph (Fuseki) opened at start-up."""
    graphs: RunGraphs = request.app.state.fuseki
    return graphs


def get_llm_calls(request: Request) -> LlmCallLog:
    """The LLM usage records (llm_calls) opened at start-up."""
    calls: LlmCallLog = request.app.state.llm_calls
    return calls


Store = Annotated[RunStore, Depends(get_run_store)]
Graphs = Annotated[RunGraphs, Depends(get_run_graphs)]
Queue = Annotated[JobQueue, Depends(get_job_queue)]


@router.post("", status_code=201)
async def start(
    body: GoalIn,
    user: SignedIn,
    store: Store,
    queue: Queue,
    settings: Annotated[Settings, Depends(get_settings)],
) -> RunSummary:
    """Start a run for a goal of the person's group; the worker picks it up at once."""
    return await runs.start_run(
        store, queue, body.goal, group_slug=user.group_slug, max_active=settings.max_active_runs
    )


@router.get("")
async def recent(user: SignedIn, store: Store) -> list[RunSummary]:
    """The group's newest runs first."""
    return await store.recent(user.group_slug, RECENT)


@router.get("/{run_id}")
async def detail(run_id: RunId, user: SignedIn, store: Store) -> RunDetail:
    """One run with its plan."""
    return await runs.run_detail(store, run_id, group_slug=user.group_slug)


@router.get("/{run_id}/draft")
async def draft(run_id: RunId, user: SignedIn, store: Store) -> Draft:
    """The checked draft waiting for approval."""
    return await runs.waiting_draft(store, run_id, group_slug=user.group_slug)


@router.get("/{run_id}/provenance/{item_id}")
async def provenance(
    run_id: RunId, item_id: ItemId, user: SignedIn, store: Store, graphs: Graphs
) -> list[Provenance]:
    """'Why?': every source behind one agenda line or e-mail of the draft."""
    return await why.item_provenance(store, graphs, run_id, item_id, group_slug=user.group_slug)


@router.get("/{run_id}/facts/{fact_id}/provenance")
async def fact_provenance(
    run_id: RunId, fact_id: FactId, user: SignedIn, store: Store, graphs: Graphs
) -> Provenance:
    """'Why?' for one fact chosen in the knowledge graph: its source."""
    return await why.fact_provenance(store, graphs, run_id, fact_id, group_slug=user.group_slug)


@router.get("/{run_id}/graph")
async def graph(run_id: RunId, user: SignedIn, store: Store, graphs: Graphs) -> GraphElements:
    """The run's facts and their sources for the knowledge-graph view."""
    return await why.run_graph_elements(store, graphs, run_id, group_slug=user.group_slug)


@router.get("/{run_id}/llm")
async def llm(
    run_id: RunId,
    user: SignedIn,
    store: Store,
    calls: Annotated[LlmCallLog, Depends(get_llm_calls)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> LlmPanel:
    """Behind the scenes: the run's LLM calls (masked requests), SAIA budget and VSR window."""
    vsr = VsrSetting(window=settings.vsr_window, exceptions=settings.vsr_window_exceptions)
    return await llm_panel.llm_panel(
        store, calls, run_id, group_slug=user.group_slug, now=datetime.now(UTC), vsr=vsr
    )


@router.post("/{run_id}/decisions")
async def decide(
    run_id: RunId, body: DecisionsIn, user: SignedIn, store: Store, queue: Queue
) -> DecisionResult:
    """Approve, edit or reject the draft's items; only approved ones are ever sent."""
    return await runs.submit_decisions(
        store, queue, run_id, body.decisions, group_slug=user.group_slug
    )


@router.get("/{run_id}/events")
async def events(
    run_id: RunId,
    user: SignedIn,
    store: Store,
    stream: Annotated[EventStream, Depends(get_event_stream)],
    last_event_id: Annotated[str | None, Header()] = None,
) -> StreamingResponse:
    """Live progress as server-sent events; a reconnect continues after `Last-Event-ID`."""
    await runs.run_detail(store, run_id, group_slug=user.group_slug)  # 404 before the stream

    async def status() -> RunState | None:
        record = await store.get(run_id)
        return record.summary.status if record else None

    after = int(last_event_id) if last_event_id and last_event_id.isdigit() else 0
    return StreamingResponse(
        sse_messages(run_id, after, log=store, stream=stream, status=status),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
