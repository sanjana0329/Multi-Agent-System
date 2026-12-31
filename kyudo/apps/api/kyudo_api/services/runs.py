"""Runs: start a goal, keep its progress and draft, take the human's decisions.

The rules live here. Storage sits behind `RunStore` (Postgres in production, memory in
tests) and the worker behind `JobQueue`, so every rule is tested without a database.
"""

from dataclasses import dataclass
from typing import Any, Literal, Protocol

from kyudo_api.contracts import (
    AgendaItem,
    Decision,
    DecisionResult,
    Draft,
    EmailDraft,
    IssueDraft,
    Plan,
    RunDetail,
    RunEvent,
    RunState,
    RunSummary,
)
from kyudo_api.graph.events import count
from kyudo_api.services.errors import UserFacingError

GOAL_LENGTH = (3, 500)
EDIT_LENGTH = 20_000
# A run in one of these states does nothing until a person acts (or never again).
FINISHED: frozenset[RunState] = frozenset({"awaiting_approval", "done", "failed"})
ALREADY_DECIDED = "This run was already decided; nothing was changed."

Job = Literal["start_run", "resume_run"]


class RunError(UserFacingError):
    """A run request Kyudo cannot do."""


class UnknownGroupError(Exception):
    """The group a run should belong to does not exist."""


@dataclass(frozen=True)
class RunRecord:
    """One run as stored: what the user sees plus what the worker needs."""

    summary: RunSummary
    group_slug: str
    plan: Plan | None = None
    error: str | None = None


class RunStore(Protocol):
    """Where runs, their events, drafts and decisions are kept."""

    async def create(self, goal: str, group_slug: str) -> RunSummary:
        """Store a new queued run; raise UnknownGroupError if the group is missing."""
        ...

    async def count_active(self) -> int:
        """Runs that are queued or running."""
        ...

    async def recent(self, group_slug: str, limit: int) -> list[RunSummary]:
        """The group's newest runs first."""
        ...

    async def get(self, run_id: str) -> RunRecord | None:
        """One run, or None."""
        ...

    async def set_status(self, run_id: str, status: RunState, *, error: str | None = None) -> None:
        """Move the run to a new state (done and failed also set the finish time)."""
        ...

    async def save_plan(self, run_id: str, plan: Plan) -> None:
        """Keep the Coordinator's plan."""
        ...

    async def save_draft(self, run_id: str, draft: Draft, checked: Draft) -> None:
        """Keep the draft before and after the Evidence Checker."""
        ...

    async def checked_draft(self, run_id: str) -> Draft | None:
        """The checked draft, or None before the run reached approval."""
        ...

    async def decide(self, run_id: str, decisions: list[Decision]) -> bool:
        """Atomically store the decisions and move the run from awaiting_approval to
        running; False (and nothing stored) if the run was not awaiting approval."""
        ...

    async def decisions(self, run_id: str) -> list[Decision]:
        """The decisions stored for the run."""
        ...

    async def mark_sent(self, run_id: str, item_ids: list[str]) -> None:
        """Note which approved items were sent."""
        ...

    async def add_event(self, event: RunEvent) -> int:
        """Keep one progress event; returns its sequence number (grows per run)."""
        ...

    async def events_after(self, run_id: str, after: int) -> list[tuple[int, RunEvent]]:
        """The run's events with a sequence number above `after`, oldest first."""
        ...

    async def audit(self, action: str, run_id: str | None, details: dict[str, Any]) -> None:
        """Write one audit-log entry (ids and counts only, no texts)."""
        ...


class JobQueue(Protocol):
    """Hands work to the background worker."""

    async def enqueue(self, job: Job, run_id: str) -> None:
        """Queue one job for a run (queuing the same job twice runs it once)."""
        ...


async def start_run(
    store: RunStore, queue: JobQueue, goal: str, *, group_slug: str, max_active: int
) -> RunSummary:
    """Check the goal, store the run and hand it to the worker."""
    text = " ".join(goal.split())
    shortest, longest = GOAL_LENGTH
    if not shortest <= len(text) <= longest:
        raise RunError(f"Please describe the goal in {shortest} to {longest} characters.", 422)
    if await store.count_active() >= max_active:
        busy = count(max_active, "run")
        raise RunError(f"Kyudo is already working on {busy}. Please try again in a minute.", 429)
    try:
        run = await store.create(text, group_slug)
    except UnknownGroupError:
        raise RunError("Kyudo is not set up yet: the demo group is missing.", 503) from None
    await store.audit("run_started", run.id, {})
    await queue.enqueue("start_run", run.id)
    return run


async def run_detail(store: RunStore, run_id: str, *, group_slug: str) -> RunDetail:
    """One run of the group with its plan (None until the Coordinator made it)."""
    record = await _record(store, run_id, group_slug)
    return RunDetail(run=record.summary, plan=record.plan)


async def waiting_draft(store: RunStore, run_id: str, *, group_slug: str) -> Draft:
    """The checked draft the human decides on."""
    record = await _record(store, run_id, group_slug)
    draft = await store.checked_draft(run_id)
    if draft is not None:
        return draft
    if record.summary.status == "failed":
        raise RunError("This run stopped before it had a draft.", 409)
    raise RunError("The draft is not ready yet: Kyudo is still working on this run.", 409)


async def submit_decisions(
    store: RunStore, queue: JobQueue, run_id: str, decisions: list[Decision], *, group_slug: str
) -> DecisionResult:
    """Store the human's decisions once and let the worker send what was approved."""
    record = await _record(store, run_id, group_slug)
    if record.summary.status != "awaiting_approval":
        if record.summary.status in ("running", "done") and await store.decisions(run_id):
            raise RunError(ALREADY_DECIDED, 409)
        raise RunError("This run is not waiting for a decision.", 409)
    draft = await store.checked_draft(run_id)
    _check(decisions, draft)
    if not await store.decide(run_id, decisions):
        raise RunError(ALREADY_DECIDED, 409)
    result = DecisionResult(
        approved=[d.id for d in decisions if d.decision != "reject"],
        rejected=[d.id for d in decisions if d.decision == "reject"],
    )
    edited = [d.id for d in decisions if d.decision == "edit"]
    details = {"approved": result.approved, "rejected": result.rejected, "edited": edited}
    await store.audit("decisions", run_id, details)
    await queue.enqueue("resume_run", run_id)
    return result


async def _record(store: RunStore, run_id: str, group_slug: str) -> RunRecord:
    """The run, if it belongs to the group; another group's run looks like no run at all."""
    record = await store.get(run_id)
    if record is None or record.group_slug != group_slug:
        raise RunError("There is no run with this id.", 404)
    return record


def _check(decisions: list[Decision], draft: Draft | None) -> None:
    """Every decision names a different item of this draft; an edit brings its new text."""
    if not decisions:
        raise RunError("Choose approve, edit or reject for at least one item.", 422)
    lines: list[AgendaItem | EmailDraft | IssueDraft] = (
        [*draft.agenda, *draft.emails, *draft.issues] if draft else []
    )
    items = {item.id for item in lines}
    ids = [d.id for d in decisions]
    if len(set(ids)) != len(ids):
        raise RunError("Each item can be decided only once.", 422)
    for decision in decisions:
        if decision.id not in items:
            raise RunError(f"There is no item {decision.id} in this draft.", 422)
        if decision.decision == "edit" and not (decision.text or "").strip():
            raise RunError(f"The edited text for {decision.id} is empty.", 422)
        if decision.text is not None and len(decision.text) > EDIT_LENGTH:
            raise RunError(f"The edited text for {decision.id} is too long.", 422)
