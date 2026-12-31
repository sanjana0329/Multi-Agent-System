"""Request budgets per API key (fixed minute/hour/day windows and the calendar month,
shared through Redis).

`reserve(key)` either takes a slot in every window and returns 0, or takes none and
returns the seconds until the full window frees up. API keys are hashed before use.
"""

import hashlib
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Protocol

from redis.asyncio import Redis


@dataclass(frozen=True)
class Limits:
    """Requests allowed per window; SAIA's published limits by default."""

    per_minute: int = 10
    per_hour: int = 200
    per_day: int = 400
    per_month: int = 3000


class CounterStore(Protocol):
    """Atomic counters that expire."""

    async def incr(self, key: str, ttl_seconds: int) -> int:
        """Increase a counter (setting its expiry when new) and return the new value."""
        ...

    async def decr(self, key: str) -> None:
        """Give one slot back."""
        ...


class MemoryCounterStore:
    """In-process counters for tests and fake mode."""

    def __init__(self, clock: Callable[[], float]) -> None:
        """Use `clock` (epoch seconds) for expiry."""
        self._clock = clock
        self._values: dict[str, tuple[int, float]] = {}

    async def incr(self, key: str, ttl_seconds: int) -> int:
        """Increase a counter and return the new value."""
        value, expires = self._values.get(key, (0, self._clock() + ttl_seconds))
        if expires <= self._clock():
            value, expires = 0, self._clock() + ttl_seconds
        self._values[key] = (value + 1, expires)
        return value + 1

    async def decr(self, key: str) -> None:
        """Give one slot back."""
        value, expires = self._values[key]
        self._values[key] = (value - 1, expires)

    def counter_names(self) -> list[str]:
        """Counter names (for tests)."""
        return list(self._values)


class RedisCounterStore:
    """Counters in Redis, shared by the API, the worker and the smoke script."""

    def __init__(self, redis: Redis) -> None:
        """Use an existing async Redis client."""
        self._redis = redis

    async def incr(self, key: str, ttl_seconds: int) -> int:
        """Increase a counter (INCR + EXPIRE NX in one round trip)."""
        async with self._redis.pipeline(transaction=True) as pipe:
            pipe.incr(key)
            pipe.expire(key, ttl_seconds, nx=True)
            value, _ = await pipe.execute()
        return int(value)

    async def decr(self, key: str) -> None:
        """Give one slot back."""
        await self._redis.decr(key)


class RateLimiter:
    """Checks every window before a request is sent."""

    def __init__(self, store: CounterStore, limits: Limits, clock: Callable[[], float]) -> None:
        """Combine a counter store, the limits and a clock (epoch seconds)."""
        self._store = store
        self._windows: tuple[tuple[str, Window, int], ...] = (
            ("m", _fixed(60), limits.per_minute),
            ("h", _fixed(3600), limits.per_hour),
            ("d", _fixed(86400), limits.per_day),
            ("mo", _calendar_month, limits.per_month),
        )
        self._clock = clock

    async def reserve(self, api_key: str) -> int:
        """Take a slot in every window (return 0) or none (return seconds to wait)."""
        key_id = hashlib.sha256(api_key.encode()).hexdigest()[:12]
        now = self._clock()
        taken: list[str] = []
        for name, window, limit in self._windows:
            bucket, seconds_left = window(now)
            counter = f"kyudo:llm:{key_id}:{name}:{bucket}"
            taken.append(counter)
            if await self._store.incr(counter, seconds_left + 5) > limit:
                for counter_key in taken:
                    await self._store.decr(counter_key)
                return seconds_left
        return 0


# A window maps "now" (epoch seconds) to its bucket name and the seconds until it ends.
Window = Callable[[float], tuple[str, int]]


def _fixed(size: int) -> Window:
    """Windows of equal length (minute, hour, day) counted from the epoch."""

    def window(now: float) -> tuple[str, int]:
        bucket = int(now // size)
        return str(bucket), int((bucket + 1) * size - now)

    return window


def _calendar_month(now: float) -> tuple[str, int]:
    """The UTC calendar month, as SAIA counts its monthly budget."""
    today = datetime.fromtimestamp(now, UTC)
    year, month = divmod(today.year * 12 + today.month, 12)  # month after this one, 0-based
    first_of_next = datetime(year, month + 1, 1, tzinfo=UTC)
    return f"{today.year}{today.month:02d}", int(first_of_next.timestamp() - now)
