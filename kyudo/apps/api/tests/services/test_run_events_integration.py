"""Run events travel from the worker to the browser through Redis (needs Redis)."""

import asyncio
import os
from datetime import UTC, datetime

import pytest
from redis.asyncio import Redis

from kyudo_api.contracts import RunEvent
from kyudo_api.services.run_events import publish_run_event, subscribe_run_events

pytestmark = pytest.mark.integration


async def test_subscriber_receives_published_events_in_order() -> None:
    redis = Redis.from_url(os.environ.get("REDIS_URL", "redis://localhost:6379/0"))
    events = [
        RunEvent(
            run_id="run-int-1",
            agent="research",
            status=status,
            message=msg,
            finding_count=n,
            at=datetime(2026, 12, 14, 9, 30, tzinfo=UTC),
        )
        for status, msg, n in [
            ("working", "Research is searching arXiv", 0),
            ("done", "Research found 2 new papers", 2),
        ]
    ]
    received: list[RunEvent] = []

    async def listen() -> None:
        async for event in subscribe_run_events(redis, "run-int-1"):
            received.append(event)
            if len(received) == 2:
                return

    listener = asyncio.create_task(listen())
    await asyncio.sleep(0.2)
    for event in events:
        await publish_run_event(redis, event)
    await asyncio.wait_for(listener, timeout=5)
    assert received == events
    await redis.aclose()
