"""The browser's live stream: history, then live events, then `end`; never an event twice."""

import asyncio
import json
from collections.abc import AsyncIterator, Awaitable, Callable

from kyudo_api.contracts import RunEvent, RunState
from kyudo_api.services.run_events import END, event_publisher, sse_messages
from tests.graph.fakes import MONDAY_MORNING
from tests.services.fakes import MemoryEventStream, MemoryRunStore

RUN = "run-3f9a1c2b7d4e"


def event(message: str) -> RunEvent:
    return RunEvent(
        run_id=RUN,
        agent="research",
        status="working",
        message=message,
        finding_count=0,
        at=MONDAY_MORNING,
    )


def status_is(state: RunState | None) -> Callable[[], Awaitable[RunState | None]]:
    async def status() -> RunState | None:
        return state

    return status


async def collect(stream_of_text: AsyncIterator[str], limit: int = 20) -> list[str]:
    messages: list[str] = []
    async for message in stream_of_text:
        messages.append(message)
        if len(messages) >= limit:
            break
    return messages


def messages_of(chunks: list[str]) -> list[str]:
    return [json.loads(c.split("data: ", 1)[1])["message"] for c in chunks if "run_event" in c]


async def test_publishing_stores_the_event_and_sends_it_with_its_number() -> None:
    store, stream = MemoryRunStore(), MemoryEventStream()

    await event_publisher(store, stream)(event("Research is searching arXiv"))

    assert store.events[RUN] == [event("Research is searching arXiv")]
    assert [(m.seq, m.event) for m in stream.sent] == [(1, event("Research is searching arXiv"))]


async def test_a_finished_run_sends_its_history_and_then_ends() -> None:
    store, stream = MemoryRunStore(), MemoryEventStream()
    for text in ("Research is searching arXiv", "Research found 2 new papers"):
        await store.add_event(event(text))

    chunks = await collect(
        sse_messages(RUN, 0, log=store, stream=stream, status=status_is("awaiting_approval"))
    )

    assert chunks[0].startswith("id: 1\nevent: run_event\n")
    assert messages_of(chunks) == ["Research is searching arXiv", "Research found 2 new papers"]
    assert chunks[-1] == END


async def test_a_reconnecting_browser_gets_only_what_it_missed() -> None:
    store, stream = MemoryRunStore(), MemoryEventStream()
    for text in ("one", "two", "three"):
        await store.add_event(event(text))

    chunks = await collect(sse_messages(RUN, 2, log=store, stream=stream, status=status_is("done")))

    assert messages_of(chunks) == ["three"]


async def test_live_events_follow_the_history_without_duplicates_until_the_run_ends() -> None:
    store, stream = MemoryRunStore(), MemoryEventStream()
    publish = event_publisher(store, stream)
    await publish(event("Research is searching arXiv"))
    chunks: list[str] = []

    async def watch() -> None:
        chunks.extend(
            await collect(
                sse_messages(RUN, 0, log=store, stream=stream, status=status_is("running"))
            )
        )

    watcher = asyncio.create_task(watch())
    await asyncio.sleep(0.01)  # the browser is connected and has the history
    await stream.send(RUN, 1, event("Research is searching arXiv"))  # an old one again
    await publish(event("Research found 2 new papers"))
    await stream.end(RUN)
    await asyncio.wait_for(watcher, 1)

    assert messages_of(chunks) == ["Research is searching arXiv", "Research found 2 new papers"]
    assert chunks[-1] == END


async def test_a_quiet_stream_sends_a_heartbeat() -> None:
    stream = MemoryEventStream()
    messages = sse_messages(
        RUN, 0, log=MemoryRunStore(), stream=stream, status=status_is("running"), heartbeat=0.01
    )

    assert await anext(messages) == ": still working\n\n"
    await messages.aclose()
