"""arXiv and DBLP answers are cached for 24 hours, so a rehearsal never hits their limits twice."""

import pytest

from kyudo_api.services.cache import cached_getter


class FakeRedis:
    def __init__(self) -> None:
        self.values: dict[str, bytes] = {}
        self.expiry: dict[str, int] = {}

    def get(self, key: str) -> bytes | None:
        return self.values.get(key)

    def set(self, key: str, value: str, ex: int) -> None:
        self.values[key] = value.encode()
        self.expiry[key] = ex


def test_second_request_for_the_same_url_comes_from_the_cache() -> None:
    fetched: list[str] = []

    def fetch(url: str) -> str:
        fetched.append(url)
        return "<feed>two papers</feed>"

    redis = FakeRedis()
    get = cached_getter(fetch, redis, namespace="arxiv")
    url = "https://export.arxiv.org/api/query?search_query=ti:provenance"
    assert get(url) == "<feed>two papers</feed>"
    assert get(url) == "<feed>two papers</feed>"
    assert fetched == [url]
    assert list(redis.expiry.values()) == [86400]


def test_cache_keys_are_hashed_and_namespaced() -> None:
    redis = FakeRedis()
    cached_getter(lambda u: "x", redis, namespace="dblp")("https://dblp.org/search?q=a b")
    [key] = redis.values
    assert key.startswith("kyudo:cache:dblp:")
    assert " " not in key


def test_a_failed_fetch_is_not_cached() -> None:
    calls = 0

    def flaky(url: str) -> str:
        nonlocal calls
        calls += 1
        if calls == 1:
            raise TimeoutError("arXiv timed out")
        return "ok"

    redis = FakeRedis()
    get = cached_getter(flaky, redis, namespace="arxiv")
    with pytest.raises(TimeoutError):
        get("https://export.arxiv.org/api/query")
    assert redis.values == {}
    assert get("https://export.arxiv.org/api/query") == "ok"
