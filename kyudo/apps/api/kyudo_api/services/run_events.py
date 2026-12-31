"""Run events from the worker to the browser: Redis pub/sub, one channel per run.

Every event is stored first (it gets a sequence number) and then published. The browser's
stream sends the stored history, then live events, and finally `end` when the run needs
nothing more from it. The sequence number is the SSE `id`, so a reconnecting browser
continues where it stopped instead of seeing events twice.
"""

import json
from collections.abc import AsyncGenerator, AsyncIterator, Awaitable, Callable
from contextlib import AbstractAsyncContextManager, asynccontextmanager
from dataclasses import dataclass
from typing import Protocol

from redis.asyncio import Redis
from redis.asyncio.client import PubSub

from kyudo_api.contracts import RunEvent, RunState

HEARTBEAT_SECONDS = 15.0


@dataclass(frozen=True)
class StreamMessage:
    """One live message: an event with its number, or the end of the stream (both None)."""

    seq: int | None
    event: RunEvent | None


class Listener(Protocol):
    """One subscription to a run's live messages."""

    async def next(self, wait_seconds: float) -> StreamMessage | None:
        """The next message, or None if nothing came within `wait_seconds`."""
        ...


class EventStream(Protocol):
    """Live delivery of run events (Redis pub/sub in production)."""

    async def send(self, run_id: str, seq: int, event: RunEvent) -> None:
        """Deliver one stored event to everyone watching the run."""
        ...

    async def end(self, run_id: str) -> None:
        """Tell watchers the run needs nothing more from them."""
        ...

    def listen(self, run_id: str) -> AbstractAsyncContextManager[Listener]:
        """Subscribe to one run while inside the block."""
        ...


class EventLog(Protocol):
    """Where events are stored (the run store)."""

    async def add_event(self, event: RunEvent) -> int:
        """Store one event and return its sequence number."""
        ...

    async def events_after(self, run_id: str, after: int) -> list[tuple[int, RunEvent]]:
        """Stored events after a sequence number."""
        ...


def channel(run_id: str) -> str:
    """Redis channel for one run's events."""
    return f"kyudo:run:{run_id}:events"


def event_publisher(log: EventLog, stream: EventStream) -> Callable[[RunEvent], Awaitable[None]]:
    """The engine's `publish`: store the event, then deliver it live."""

    async def publish(event: RunEvent) -> None:
        seq = await log.add_event(event)
        await stream.send(event.run_id, seq, event)

    return publish


async def sse_messages(
    run_id: str,
    after: int,
    *,
    log: EventLog,
    stream: EventStream,
    status: Callable[[], Awaitable[RunState | None]],
    heartbeat: float = HEARTBEAT_SECONDS,
) -> AsyncGenerator[str]:
    """The run's server-sent events: history after `after`, then live, then `end`."""
    async with stream.listen(run_id) as listener:  # listen first, so nothing is missed
        for seq, event in await log.events_after(run_id, after):
            yield _sse(seq, event)
            after = seq
        if await status() in ("awaiting_approval", "done", "failed"):
            yield END
            return
        while True:
            message = await listener.next(heartbeat)
            if message is None:
                yield ": still working\n\n"  # keeps proxies from closing a quiet stream
            elif message.event is None:
                yield END
                return
            elif message.seq is not None and message.seq > after:
                yield _sse(message.seq, message.event)
                after = message.seq


END = "event: end\ndata: {}\n\n"


def _sse(seq: int, event: RunEvent) -> str:
    return f"id: {seq}\nevent: run_event\ndata: {event.model_dump_json()}\n\n"


class RedisEventStream:
    """EventStream on Redis pub/sub."""

    def __init__(self, redis: Redis) -> None:
        """Use one Redis connection pool."""
        self._redis = redis

    async def send(self, run_id: str, seq: int, event: RunEvent) -> None:
        """Publish one event with its number."""
        payload = {"seq": seq, "event": event.model_dump(mode="json")}
        await self._redis.publish(channel(run_id), json.dumps(payload))

    async def end(self, run_id: str) -> None:
        """Publish the end of the stream."""
        await self._redis.publish(channel(run_id), json.dumps({"end": True}))

    @asynccontextmanager
    async def listen(self, run_id: str) -> AsyncIterator[Listener]:
        """Subscribe to the run's channel while inside the block."""
        pubsub = self._redis.pubsub()
        await pubsub.subscribe(channel(run_id))
        try:
            yield _RedisListener(pubsub)
        finally:
            await pubsub.unsubscribe(channel(run_id))
            await pubsub.aclose()  # type: ignore[no-untyped-call]  # redis-py lacks hints here


class _RedisListener:
    def __init__(self, pubsub: PubSub) -> None:
        self._pubsub = pubsub

    async def next(self, wait_seconds: float) -> StreamMessage | None:
        message = await self._pubsub.get_message(
            ignore_subscribe_messages=True, timeout=wait_seconds
        )
        if message is None or message.get("type") != "message":
            return None
        return _parse(message["data"])


def _parse(data: bytes | str) -> StreamMessage:
    payload = json.loads(data)
    if payload.get("end"):
        return StreamMessage(seq=None, event=None)
    return StreamMessage(seq=payload["seq"], event=RunEvent.model_validate(payload["event"]))


async def publish_run_event(redis: Redis, event: RunEvent, seq: int = 0) -> None:
    """Send one event to everyone watching the run."""
    await RedisEventStream(redis).send(event.run_id, seq, event)


async def subscribe_run_events(redis: Redis, run_id: str) -> AsyncIterator[RunEvent]:
    """Yield the run's events as they are published (until the stream ends)."""
    async with RedisEventStream(redis).listen(run_id) as listener:
        while True:
            message = await listener.next(HEARTBEAT_SECONDS)
            if message is None:
                continue
            if message.event is None:
                return
            yield message.event
