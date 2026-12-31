"""SAIA allows 10 requests/minute, 200/hour and 400/day per key; Kyudo never exceeds that."""

from kyudo_api.llm.limits import Limits, MemoryCounterStore, RateLimiter

START = 1_797_206_400.0  # Mon 14 Dec 2026 00:00 UTC, a whole day boundary


class Clock:
    def __init__(self, now: float) -> None:
        self.now = now

    def __call__(self) -> float:
        return self.now


def make(limits: Limits | None = None) -> tuple[RateLimiter, Clock]:
    clock = Clock(START + 5)
    return RateLimiter(MemoryCounterStore(clock), limits or Limits(), clock), clock


async def test_tenth_call_in_a_minute_passes_and_eleventh_waits_for_the_next_minute() -> None:
    limiter, _ = make()
    for _ in range(10):
        assert await limiter.reserve("saia-key-a") == 0
    assert await limiter.reserve("saia-key-a") == 55


async def test_calls_pass_again_once_the_minute_is_over() -> None:
    limiter, clock = make()
    for _ in range(10):
        await limiter.reserve("saia-key-a")
    clock.now += 60
    assert await limiter.reserve("saia-key-a") == 0


async def test_each_key_has_its_own_budget() -> None:
    limiter, _ = make()
    for _ in range(10):
        await limiter.reserve("saia-key-a")
    assert await limiter.reserve("saia-key-b") == 0


async def test_hour_limit_waits_for_the_next_hour_without_using_minute_slots() -> None:
    limiter, clock = make(Limits(per_minute=10, per_hour=3, per_day=400))
    for _ in range(3):
        assert await limiter.reserve("k") == 0
    assert await limiter.reserve("k") == 3600 - 5
    clock.now += 3600
    for _ in range(3):
        assert await limiter.reserve("k") == 0


async def test_key_names_never_contain_the_api_key() -> None:
    store = MemoryCounterStore(Clock(START))
    limiter = RateLimiter(store, Limits(), Clock(START))
    await limiter.reserve("sk-secret-value")
    assert all("sk-secret-value" not in key for key in store.counter_names())


async def test_month_limit_waits_until_the_first_of_next_month() -> None:
    limiter, clock = make(Limits(per_month=2))
    assert await limiter.reserve("k") == 0
    clock.now += 86400  # Tue 15 Dec: the day window is new, the month is not
    assert await limiter.reserve("k") == 0
    clock.now += 86400  # Wed 16 Dec 00:00:05 UTC
    first_of_january = 1_798_761_600.0  # Fri 1 Jan 2027 00:00 UTC
    assert await limiter.reserve("k") == int(first_of_january - clock.now)
    clock.now = first_of_january + 1
    assert await limiter.reserve("k") == 0
