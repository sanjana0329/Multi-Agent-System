"""24-hour cache for public sources (arXiv, DBLP) in Redis.

Wraps any `get(url) -> str` used by the member clients; failed fetches are never cached.
"""

import hashlib
from collections.abc import Callable
from typing import Protocol

DAY = 86400


class SyncCache(Protocol):
    """The two Redis commands the cache needs (redis.Redis fits)."""

    def get(self, key: str) -> bytes | str | None:
        """Read a value."""
        ...

    def set(self, key: str, value: str, ex: int) -> object:
        """Write a value that expires after `ex` seconds."""
        ...


def cached_getter(
    fetch: Callable[[str], str], cache: SyncCache, namespace: str, ttl_seconds: int = DAY
) -> Callable[[str], str]:
    """Return a `get(url)` that answers from the cache when it can."""

    def get(url: str) -> str:
        key = f"kyudo:cache:{namespace}:{hashlib.sha256(url.encode()).hexdigest()}"
        hit = cache.get(key)
        if hit is not None:
            return hit.decode() if isinstance(hit, bytes) else hit
        body = fetch(url)
        cache.set(key, body, ex=ttl_seconds)
        return body

    return get
