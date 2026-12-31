"""In-memory stand-ins for the run store, the job queue and the live event stream."""

import asyncio
from collections import defaultdict
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import replace
from datetime import datetime, timedelta
from typing import Any

from fastapi import FastAPI

from kyudo_api.config import Settings, get_settings
from kyudo_api.contracts import Decision, Draft, Plan, RunEvent, RunState, RunSummary
from kyudo_api.db.models import new_run_id
from kyudo_api.llm.router import LlmCallRecord
from kyudo_api.services.auth import Credentials, SignedInUser
from kyudo_api.services.passwords import hash_password
from kyudo_api.services.run_events import StreamMessage
from kyudo_api.services.runs import Job, RunRecord, UnknownGroupError
from tests.graph.fakes import MONDAY_MORNING


class MemoryRunStore:
    """Keeps runs in dicts; behaves like the Postgres store (the shared store tests prove it)."""

    def __init__(self, groups: tuple[str, ...] = ("vsr-demo",)) -> None:
        """Start empty with the given groups."""
        self._groups = groups
        self.runs: dict[str, RunRecord] = {}
        self.drafts: dict[str, tuple[Draft, Draft]] = {}
        self.decided: dict[str, list[Decision]] = {}
        self.sent: dict[str, list[str]] = defaultdict(list)
        self.events: dict[str, list[RunEvent]] = defaultdict(list)
        self.audit_log: list[tuple[str, str | None, dict[str, Any]]] = []

    async def create(self, goal: str, group_slug: str) -> RunSummary:
        """Store a queued run."""
        if group_slug not in self._groups:
            raise UnknownGroupError(group_slug)
        created = MONDAY_MORNING + timedelta(seconds=len(self.runs))
        run = RunSummary(id=new_run_id(), goal=goal, status="queued", created_at=created)
        self.runs[run.id] = RunRecord(summary=run, group_slug=group_slug)
        return run

    async def count_active(self) -> int:
        """Queued or running runs."""
        return sum(r.summary.status in ("queued", "running") for r in self.runs.values())

    async def recent(self, group_slug: str, limit: int) -> list[RunSummary]:
        """The group's newest first."""
        mine = (r.summary for r in self.runs.values() if r.group_slug == group_slug)
        runs = sorted(mine, key=_created, reverse=True)
        return runs[:limit]

    async def get(self, run_id: str) -> RunRecord | None:
        """One run."""
        return self.runs.get(run_id)

    async def set_status(self, run_id: str, status: RunState, *, error: str | None = None) -> None:
        """New state (and error)."""
        record = self.runs[run_id]
        summary = record.summary.model_copy(update={"status": status})
        self.runs[run_id] = replace(record, summary=summary, error=error)

    async def save_plan(self, run_id: str, plan: Plan) -> None:
        """Keep the plan."""
        self.runs[run_id] = replace(self.runs[run_id], plan=plan)

    async def save_draft(self, run_id: str, draft: Draft, checked: Draft) -> None:
        """Keep both drafts."""
        self.drafts[run_id] = (draft, checked)

    async def checked_draft(self, run_id: str) -> Draft | None:
        """The checked draft."""
        return self.drafts[run_id][1] if run_id in self.drafts else None

    async def decide(self, run_id: str, decisions: list[Decision]) -> bool:
        """Store decisions only while the run awaits approval."""
        if self.runs[run_id].summary.status != "awaiting_approval":
            return False
        self.decided[run_id] = list(decisions)
        await self.set_status(run_id, "running")
        return True

    async def decisions(self, run_id: str) -> list[Decision]:
        """The stored decisions."""
        return list(self.decided.get(run_id, []))

    async def mark_sent(self, run_id: str, item_ids: list[str]) -> None:
        """Note what was sent."""
        self.sent[run_id].extend(i for i in item_ids if i not in self.sent[run_id])

    async def add_event(self, event: RunEvent) -> int:
        """Keep the event; its number is its position."""
        self.events[event.run_id].append(event)
        return len(self.events[event.run_id])

    async def events_after(self, run_id: str, after: int) -> list[tuple[int, RunEvent]]:
        """Events after a number."""
        numbered = enumerate(self.events.get(run_id, []), start=1)
        return [(seq, event) for seq, event in numbered if seq > after]

    async def audit(self, action: str, run_id: str | None, details: dict[str, Any]) -> None:
        """Keep the entry."""
        self.audit_log.append((action, run_id, details))


def _created(run: RunSummary) -> datetime:
    return run.created_at


class MemoryQueue:
    """Remembers queued jobs."""

    def __init__(self) -> None:
        """Nothing queued yet."""
        self.jobs: list[tuple[Job, str]] = []

    async def enqueue(self, job: Job, run_id: str) -> None:
        """Queue once."""
        if (job, run_id) not in self.jobs:
            self.jobs.append((job, run_id))


class MemoryEventStream:
    """Live events per run through asyncio queues (Redis pub/sub in production)."""

    def __init__(self) -> None:
        """No listeners yet."""
        self._listeners: dict[str, list[asyncio.Queue[StreamMessage]]] = defaultdict(list)
        self.sent: list[StreamMessage] = []

    async def send(self, run_id: str, seq: int, event: RunEvent) -> None:
        """Deliver one event to everyone listening."""
        await self._deliver(run_id, StreamMessage(seq=seq, event=event))

    async def end(self, run_id: str) -> None:
        """Tell listeners the run needs nothing more from them."""
        await self._deliver(run_id, StreamMessage(seq=None, event=None))

    async def _deliver(self, run_id: str, message: StreamMessage) -> None:
        self.sent.append(message)
        for queue in self._listeners[run_id]:
            await queue.put(message)

    @asynccontextmanager
    async def listen(self, run_id: str) -> AsyncIterator["MemoryListener"]:
        """Listen to one run while inside the block."""
        queue: asyncio.Queue[StreamMessage] = asyncio.Queue()
        self._listeners[run_id].append(queue)
        try:
            yield MemoryListener(queue)
        finally:
            self._listeners[run_id].remove(queue)


class MemoryListener:
    """One subscriber's queue."""

    def __init__(self, queue: "asyncio.Queue[StreamMessage]") -> None:
        """Wrap the queue."""
        self._queue = queue

    async def next(self, wait_seconds: float) -> StreamMessage | None:
        """The next message, or None after `wait_seconds`."""
        try:
            return await asyncio.wait_for(self._queue.get(), wait_seconds)
        except TimeoutError:
            return None


class MemoryUsers:
    """Accounts in a dict, with real Argon2 hashes."""

    def __init__(self) -> None:
        """Start without accounts."""
        self._accounts: dict[str, tuple[Credentials, SignedInUser | None]] = {}

    def add(self, email: str, name: str, password: str, group: tuple[str, str] | None) -> None:
        """Add an account, in a group (slug, name) or in none."""
        user_id = f"user-{len(self._accounts) + 1}"
        person = SignedInUser(user_id, email, name, *group) if group else None
        self._accounts[email] = (Credentials(user_id, hash_password(password)), person)

    def remove(self, email: str) -> None:
        """Delete an account."""
        del self._accounts[email]

    async def credentials(self, email: str) -> Credentials | None:
        """The account with this e-mail."""
        found = self._accounts.get(email)
        return found[0] if found else None

    async def signed_in(self, user_id: str) -> SignedInUser | None:
        """The account with its group."""
        for credentials, person in self._accounts.values():
            if credentials.user_id == user_id:
                return person
        return None


class MemorySessions:
    """Sessions in a dict; remembers the lifetimes asked for."""

    def __init__(self) -> None:
        """Start without sessions."""
        self._sessions: dict[str, str] = {}
        self.lifetimes: list[int] = []

    def stored_keys(self) -> set[str]:
        """What the store holds (to prove the raw cookie is not among it)."""
        return set(self._sessions)

    async def save(self, key: str, user_id: str, seconds: int) -> None:
        """Keep a session."""
        self._sessions[key] = user_id
        self.lifetimes.append(seconds)

    async def find(self, key: str) -> str | None:
        """The account of a session."""
        return self._sessions.get(key)

    async def delete(self, key: str) -> None:
        """End a session."""
        self._sessions.pop(key, None)


class MemoryAttempts:
    """Failed sign-ins in a dict (no clock: tests never wait 15 minutes)."""

    def __init__(self) -> None:
        """Start without failures."""
        self._counts: dict[str, int] = defaultdict(int)
        self.lifetimes: set[int] = set()

    async def count(self, key: str) -> int:
        """Failures of this key."""
        return self._counts[key]

    async def add(self, key: str, seconds: int) -> None:
        """Count one failure."""
        self._counts[key] += 1
        self.lifetimes.add(seconds)

    async def clear(self, key: str) -> None:
        """Forget the failures of this key."""
        self._counts.pop(key, None)


DEMO_LOGIN = {"email": "demo@example.org", "password": "correct horse battery staple"}


def with_memory_accounts(app: FastAPI) -> MemoryUsers:
    """Give a store-free app accounts and sessions in memory, with the demo professor."""
    users = MemoryUsers()
    users.add(
        DEMO_LOGIN["email"],
        "Demo professor",
        DEMO_LOGIN["password"],
        ("vsr-demo", "Demo research group"),
    )
    app.state.user_directory, app.state.session_store = users, MemorySessions()
    app.state.attempt_counter = MemoryAttempts()
    app.dependency_overrides[get_settings] = lambda: Settings(_env_file=None, app_env="test")
    return users


class MemoryLlmCallLog:
    """LLM usage records in memory: records them like the worker, reads them like the API."""

    def __init__(self) -> None:
        """Start empty."""
        self.calls: list[LlmCallRecord] = []

    async def record(self, call: LlmCallRecord) -> None:
        """Keep one record."""
        self.calls.append(call)

    async def calls_for_run(self, run_id: str) -> list[LlmCallRecord]:
        """The run's calls, oldest first."""
        return sorted((c for c in self.calls if c.run_id == run_id), key=lambda c: c.at)

    async def endpoint_attempts_since(self, endpoint: str, moment: datetime) -> int:
        """Tries sent to one server since a moment, over all runs."""
        return sum(c.attempts for c in self.calls if c.endpoint == endpoint and c.at >= moment)
