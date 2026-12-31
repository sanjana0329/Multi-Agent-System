"""The LLM router picks the allowed endpoint, respects limits, hides names and never crashes."""

from dataclasses import dataclass, field
from datetime import UTC, datetime
from zoneinfo import ZoneInfo

import pytest
from pydantic import BaseModel

from kyudo_api.llm.errors import LlmRequestError, LlmTransientError, LlmUnavailable
from kyudo_api.llm.fake import FakeBackend
from kyudo_api.llm.limits import Limits, MemoryCounterStore, RateLimiter
from kyudo_api.llm.router import (
    PREVIEW_CHARS,
    ChatMessage,
    Endpoint,
    LlmCallRecord,
    LlmRouter,
)

BERLIN = ZoneInfo("Europe/Berlin")
EVENING = datetime(2026, 12, 14, 18, 30, tzinfo=BERLIN)  # inside VSR window
MORNING = datetime(2026, 12, 14, 9, 30, tzinfo=BERLIN)  # outside VSR window
ASK = [ChatMessage("system", "You plan meetings."), ChatMessage("user", "Plan Thursday.")]

SAIA = Endpoint("saia", "https://chat-ai.example.org/v1", "saia-key", "planner-m", "fast-m", 3)
VSR = Endpoint("vsr", "https://vsr.example.org/v1", "vsr-key", "vsr-m", "vsr-m", 2)


class AgendaLine(BaseModel):
    text: str
    owner: str


class SwapMasker:
    """Stands in for the pseudonymiser: hides one fictional name."""

    def mask(self, text: str) -> tuple[str, dict[str, str]]:
        return text.replace("Anna Müller", "P3"), {"P3": "Anna Müller"}

    def unmask(self, text: str, mapping: dict[str, str]) -> str:
        for placeholder, original in mapping.items():
            text = text.replace(placeholder, original)
        return text


@dataclass
class Recorder:
    calls: list[LlmCallRecord] = field(default_factory=list)

    async def record(self, call: LlmCallRecord) -> None:
        self.calls.append(call)


@dataclass
class Sleeper:
    waits: list[float] = field(default_factory=list)

    async def __call__(self, seconds: float) -> None:
        self.waits.append(seconds)


def make_router(
    backend: FakeBackend,
    *,
    now: datetime = MORNING,
    mode: str = "auto",
    vsr: Endpoint | None = VSR,
    limits: Limits | None = None,
) -> tuple[LlmRouter, Recorder, Sleeper]:
    recorder, sleeper = Recorder(), Sleeper()
    epoch = lambda: now.timestamp()  # noqa: E731
    router = LlmRouter(
        mode=mode,
        saia=SAIA,
        vsr=vsr,
        ollama=None,
        backend=backend,
        limiter=RateLimiter(MemoryCounterStore(epoch), limits or Limits(), epoch),
        masker=SwapMasker(),
        recorder=recorder,
        clock=lambda: now,
        sleep=sleeper,
        vsr_window="18:00-20:00",
        vsr_exceptions="",
    )
    return router, recorder, sleeper


async def test_auto_uses_vsr_inside_its_window() -> None:
    backend = FakeBackend({"plan": "Agenda ready."})
    router, recorder, _ = make_router(backend, now=EVENING)
    assert await router.complete_text(ASK, purpose="plan", run_id="run-1") == "Agenda ready."
    assert backend.calls[0].endpoint == "vsr"
    assert recorder.calls[0].endpoint == "vsr" and recorder.calls[0].ok


async def test_auto_uses_saia_outside_the_vsr_window() -> None:
    backend = FakeBackend({"plan": "Agenda ready."})
    router, _, _ = make_router(backend, now=MORNING)
    await router.complete_text(ASK, purpose="plan", run_id="run-1")
    assert backend.calls[0].endpoint == "saia"


async def test_planner_tier_uses_the_planner_model() -> None:
    backend = FakeBackend({"plan": "ok"})
    router, _, _ = make_router(backend)
    await router.complete_text(ASK, purpose="plan", run_id="run-1", tier="planner")
    await router.complete_text(ASK, purpose="plan", run_id="run-1")
    assert [c.model for c in backend.calls] == ["planner-m", "fast-m"]


async def test_failing_vsr_falls_back_to_saia_and_rests_for_a_while() -> None:
    backend = FakeBackend({"plan": "ok"}, fail_endpoints={"vsr": LlmTransientError("timeout")})
    router, recorder, _ = make_router(backend, now=EVENING)
    assert await router.complete_text(ASK, purpose="plan", run_id="run-1") == "ok"
    await router.complete_text(ASK, purpose="plan", run_id="run-1")
    assert [c.endpoint for c in backend.calls] == ["vsr", "saia", "saia"]
    assert recorder.calls[-1].endpoint == "saia"


async def test_vsr_answering_with_an_error_also_falls_back_to_saia() -> None:
    # 10 Dec: the VSR address answered with a 404 page; SAIA must take over, not the run fail.
    gone = LlmRequestError("model 'vsr-m' not found on vsr (404)")
    backend = FakeBackend({"plan": "ok"}, fail_endpoints={"vsr": gone})
    router, recorder, _ = make_router(backend, now=EVENING)

    assert await router.complete_text(ASK, purpose="plan", run_id="run-1") == "ok"
    await router.complete_text(ASK, purpose="plan", run_id="run-1")

    assert [c.endpoint for c in backend.calls] == ["vsr", "saia", "saia"]
    outcomes = [(c.endpoint, c.ok) for c in recorder.calls]
    assert outcomes == [("vsr", False), ("saia", True), ("saia", True)]
    assert "404" in (recorder.calls[0].error or "")


async def test_saia_answering_with_an_error_still_stops_with_a_clear_reason() -> None:
    wrong_key = LlmRequestError("wrong key (401)")
    backend = FakeBackend({"plan": "ok"}, fail_endpoints={"saia": wrong_key})
    router, _, _ = make_router(backend, now=MORNING)

    with pytest.raises(LlmUnavailable, match="SAIA could not answer: wrong key"):
        await router.complete_text(ASK, purpose="plan", run_id="run-1")


async def test_rate_limited_saia_backs_off_then_answers() -> None:
    busy = LlmTransientError("429", retry_after=None)
    backend = FakeBackend({"plan": [busy, busy, "ok"]})
    router, recorder, sleeper = make_router(backend)
    assert await router.complete_text(ASK, purpose="plan", run_id="run-1") == "ok"
    assert sleeper.waits == [1, 2]
    assert recorder.calls[0].ok and recorder.calls[0].attempts == 3


async def test_three_retries_then_llm_unavailable() -> None:
    backend = FakeBackend({"plan": [LlmTransientError("429")]})
    router, recorder, sleeper = make_router(backend)
    with pytest.raises(LlmUnavailable, match="SAIA did not answer"):
        await router.complete_text(ASK, purpose="plan", run_id="run-1")
    assert sleeper.waits == [1, 2, 4]
    assert len(backend.calls) == 4
    assert not recorder.calls[0].ok


async def test_names_are_masked_before_sending_and_restored_in_the_answer() -> None:
    backend = FakeBackend({"email": "Hi P3, your abstract is due Fri 18 Dec."})
    router, _, _ = make_router(backend)
    ask = [ChatMessage("user", "Write to Anna Müller about the abstract.")]
    answer = await router.complete_text(ask, purpose="email", run_id="run-1")
    assert "Anna Müller" not in backend.calls[0].messages[0].content
    assert answer == "Hi Anna Müller, your abstract is due Fri 18 Dec."


async def test_each_call_keeps_a_short_preview_of_the_masked_request_never_a_name() -> None:
    backend = FakeBackend({"email": "Hi P3."})
    router, recorder, _ = make_router(backend)
    ask = [
        ChatMessage("system", "You write short e-mails."),
        ChatMessage("user", "Write to Anna Müller about the abstract. " + "x" * PREVIEW_CHARS),
    ]
    await router.complete_text(ask, purpose="email", run_id="run-1")

    [call] = recorder.calls
    assert call.request_preview is not None
    assert call.request_preview.startswith("Write to P3 about the abstract.")
    assert "Anna Müller" not in call.request_preview
    assert "You write short e-mails" not in call.request_preview  # the data, not our prompt
    assert len(call.request_preview) == PREVIEW_CHARS + 1 and call.request_preview.endswith("…")


async def test_structured_answer_is_validated_and_unmasked() -> None:
    backend = FakeBackend({"agenda": {"text": "P3 presents the abstract", "owner": "P3"}})
    router, _, _ = make_router(backend)
    line = await router.complete_structured(ASK, AgendaLine, purpose="agenda", run_id="run-1")
    assert line == AgendaLine(text="Anna Müller presents the abstract", owner="Anna Müller")


async def test_short_budget_wait_is_slept_through() -> None:
    backend = FakeBackend({"plan": "ok"})
    router, _, sleeper = make_router(
        backend, now=datetime(2026, 12, 14, 9, 30, 50, tzinfo=BERLIN), limits=Limits(per_minute=1)
    )
    await router.complete_text(ASK, purpose="plan", run_id="run-1")
    with pytest.raises(LlmUnavailable):  # the fake clock never moves, so the slot never frees
        await router.complete_text(ASK, purpose="plan", run_id="run-1")
    assert sleeper.waits[0] == 10


async def test_used_up_budget_is_a_clear_unavailable() -> None:
    backend = FakeBackend({"plan": "ok"})
    router, _, _ = make_router(backend, limits=Limits(per_hour=1))
    await router.complete_text(ASK, purpose="plan", run_id="run-1")
    with pytest.raises(LlmUnavailable, match="SAIA request budget is used up"):
        await router.complete_text(ASK, purpose="plan", run_id="run-1")


async def test_fake_mode_never_touches_real_endpoints() -> None:
    backend = FakeBackend({"plan": "fake plan"})
    router, _, _ = make_router(backend, mode="fake")
    assert await router.complete_text(ASK, purpose="plan", run_id="run-1") == "fake plan"
    assert backend.calls[0].endpoint == "fake"


async def test_unknown_structured_purpose_in_fake_mode_is_unavailable() -> None:
    router, _, _ = make_router(FakeBackend({}), mode="fake")
    with pytest.raises(LlmUnavailable, match="no fake answer for 'agenda'"):
        await router.complete_structured(ASK, AgendaLine, purpose="agenda", run_id="run-1")


async def test_saia_mode_without_vsr_never_uses_vsr() -> None:
    backend = FakeBackend({"plan": "ok"})
    router, _, _ = make_router(backend, now=EVENING, mode="saia")
    await router.complete_text(ASK, purpose="plan", run_id="run-1")
    assert backend.calls[0].endpoint == "saia"


def test_record_time_is_timezone_aware() -> None:
    record = LlmCallRecord(
        run_id="r",
        purpose="p",
        endpoint="saia",
        model="m",
        ok=True,
        attempts=1,
        latency_ms=12,
        error=None,
        at=datetime(2026, 12, 14, tzinfo=UTC),
    )
    assert record.at.tzinfo is not None


async def test_router_built_from_settings_in_fake_mode_answers_offline(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from kyudo_api.config import Settings
    from kyudo_api.llm.router import build_router

    monkeypatch.setenv("LLM_MODE", "fake")
    router = build_router(Settings(_env_file=None), backend=FakeBackend({"plan": "offline"}))
    assert await router.complete_text(ASK, purpose="plan", run_id=None) == "offline"


def test_router_built_from_settings_only_has_endpoints_with_keys(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from kyudo_api.config import Settings
    from kyudo_api.llm.router import configured_endpoints

    monkeypatch.setenv("SAIA_API_KEY", "k")
    monkeypatch.setenv("SAIA_MODEL_FAST", "fast-m")
    monkeypatch.setenv("SAIA_MODEL_PLANNER", "planner-m")
    endpoints = configured_endpoints(Settings(_env_file=None))
    assert endpoints["saia"] is not None and endpoints["saia"].max_parallel == 3
    assert endpoints["vsr"] is None and endpoints["ollama"] is None
