"""LLM router: every LLM call in Kyudo goes through here.

It picks the allowed endpoint (VSR inside its window when healthy, otherwise SAIA), keeps
SAIA's request budget, masks personal data before sending and restores it afterwards,
retries temporary failures with backoff, and records every call: usage, plus a short
preview of the request's data as it left Kyudo (already masked, never our prompt text).
"""

import asyncio
import json
import logging
import time
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Literal, Protocol

from pydantic import BaseModel, ValidationError

from kyudo_api.config import Settings
from kyudo_api.llm.endpoints import vsr_window_open
from kyudo_api.llm.errors import LlmRequestError, LlmTransientError, LlmUnavailable
from kyudo_api.llm.limits import CounterStore, Limits, MemoryCounterStore, RateLimiter

log = logging.getLogger("kyudo.llm")

Tier = Literal["planner", "fast"]
EndpointName = Literal["saia", "vsr", "ollama", "fake"]
DISPLAY = {"saia": "SAIA", "vsr": "The VSR server", "ollama": "Ollama", "fake": "The fake LLM"}
SEPARATOR = "\n␞\n"  # keeps messages apart while masking them in one pass
PREVIEW_CHARS = 1200  # enough to show the request on the projector, small in the database


@dataclass(frozen=True)
class ChatMessage:
    """One chat message."""

    role: Literal["system", "user", "assistant"]
    content: str


@dataclass(frozen=True)
class Endpoint:
    """An OpenAI-compatible chat endpoint."""

    name: EndpointName
    base_url: str
    api_key: str
    model_planner: str
    model_fast: str
    max_parallel: int

    def model(self, tier: Tier) -> str:
        """Model id for the tier."""
        return self.model_planner if tier == "planner" else self.model_fast


FAKE_ENDPOINT = Endpoint("fake", "http://fake.invalid/v1", "fake", "fake-planner", "fake-fast", 8)


@dataclass(frozen=True)
class LlmCallRecord:
    """Usage record of one routed call (stored in llm_calls; the preview is masked data only)."""

    run_id: str | None
    purpose: str
    endpoint: str
    model: str
    ok: bool
    attempts: int
    latency_ms: int
    error: str | None
    at: datetime
    request_preview: str | None = None


class ChatBackend(Protocol):
    """Sends one request to one endpoint."""

    async def complete(
        self,
        endpoint: Endpoint,
        model: str,
        messages: list[ChatMessage],
        schema: type[BaseModel] | None,
        purpose: str,
    ) -> BaseModel | str:
        """Return text, or an instance of `schema` when one is given."""
        ...


class Masker(Protocol):
    """Hides personal data before sending and restores it afterwards."""

    def mask(self, text: str) -> tuple[str, dict[str, str]]:
        """Return masked text and the placeholder mapping."""
        ...

    def unmask(self, text: str, mapping: dict[str, str]) -> str:
        """Put the originals back."""
        ...


class UsageRecorder(Protocol):
    """Stores usage records."""

    async def record(self, call: LlmCallRecord) -> None:
        """Store one record."""
        ...


class IdentityMasker:
    """Masks nothing. Replaced by the pseudonymiser once it is merged."""

    def mask(self, text: str) -> tuple[str, dict[str, str]]:
        """Return the text unchanged."""
        return text, {}

    def unmask(self, text: str, mapping: dict[str, str]) -> str:
        """Return the text unchanged."""
        return text


class LogRecorder:
    """Writes usage records to the log only."""

    async def record(self, call: LlmCallRecord) -> None:
        """Log one record."""
        log.info("llm_call %s", json.dumps({**call.__dict__, "at": call.at.isoformat()}))


class LlmRouter:
    """Routes LLM calls; see the module docstring."""

    def __init__(
        self,
        *,
        mode: str,
        saia: Endpoint | None,
        vsr: Endpoint | None,
        ollama: Endpoint | None,
        backend: ChatBackend,
        limiter: RateLimiter,
        masker: Masker,
        recorder: UsageRecorder,
        clock: Callable[[], datetime],
        sleep: Callable[[float], Awaitable[None]],
        vsr_window: str,
        vsr_exceptions: str,
        retries: int = 3,
        max_wait_s: float = 30,
        vsr_rest_s: float = 300,
    ) -> None:
        """Wire the router; every outside dependency is injected."""
        if mode not in {"auto", "saia", "vsr", "ollama", "fake"}:
            raise ValueError(f"LLM_MODE must be auto, saia, vsr, ollama or fake, got {mode!r}")
        self._mode = mode
        self._endpoints = {"saia": saia, "vsr": vsr, "ollama": ollama, "fake": FAKE_ENDPOINT}
        self._backend = backend
        self._limiter = limiter
        self._masker = masker
        self._recorder = recorder
        self._clock = clock
        self._sleep = sleep
        self._vsr_window = vsr_window
        self._vsr_exceptions = vsr_exceptions
        self._retries = retries
        self._max_wait_s = max_wait_s
        self._vsr_rest_s = vsr_rest_s
        self._vsr_resting_until = 0.0
        self._slots = {
            name: asyncio.Semaphore(ep.max_parallel)
            for name, ep in self._endpoints.items()
            if ep is not None
        }

    async def complete_text(
        self, messages: list[ChatMessage], *, purpose: str, run_id: str | None, tier: Tier = "fast"
    ) -> str:
        """Answer in plain text."""
        answer = await self._complete(messages, None, purpose, run_id, tier)
        assert isinstance(answer, str)  # noqa: S101 - guaranteed by schema=None
        return answer

    async def complete_structured[T: BaseModel](
        self,
        messages: list[ChatMessage],
        schema: type[T],
        *,
        purpose: str,
        run_id: str | None,
        tier: Tier = "fast",
    ) -> T:
        """Answer as a validated instance of `schema`."""
        answer = await self._complete(messages, schema, purpose, run_id, tier)
        return schema.model_validate(
            answer.model_dump() if isinstance(answer, BaseModel) else answer
        )

    # ----------------------------------------------------------------- internals

    def _candidates(self) -> list[Endpoint]:
        """Endpoints to try, in order, for the current mode and time."""
        if self._mode != "auto":
            endpoint = self._endpoints[self._mode]
            if endpoint is None:
                raise LlmUnavailable(
                    f"LLM_MODE is {self._mode!r} but that endpoint has no settings"
                )
            return [endpoint]
        now = self._clock()
        order: list[Endpoint] = []
        vsr = self._endpoints["vsr"]
        if (
            vsr is not None
            and now.timestamp() >= self._vsr_resting_until
            and vsr_window_open(now, self._vsr_window, self._vsr_exceptions)
        ):
            order.append(vsr)
        order += [ep for name in ("saia", "ollama") if (ep := self._endpoints[name]) is not None]
        if not order:
            raise LlmUnavailable("No LLM endpoint is configured (set SAIA_API_KEY)")
        return order

    async def _complete(
        self,
        messages: list[ChatMessage],
        schema: type[BaseModel] | None,
        purpose: str,
        run_id: str | None,
        tier: Tier,
    ) -> BaseModel | str:
        joined, mapping = self._masker.mask(SEPARATOR.join(m.content for m in messages))
        parts = joined.split(SEPARATOR)
        if len(parts) != len(messages):
            raise LlmUnavailable("Masking changed the message layout; nothing was sent")
        masked = [ChatMessage(m.role, p) for m, p in zip(messages, parts, strict=True)]

        candidates = self._candidates()
        for index, endpoint in enumerate(candidates):
            fallback_left = self._mode == "auto" and index < len(candidates) - 1
            try:
                answer = await self._call(
                    endpoint, masked, schema, purpose, run_id, tier, fallback_left
                )
            except (LlmTransientError, LlmRequestError, ValidationError):
                # Only reached while another endpoint is left: busy, gone or a wrong answer
                # from one server (VSR moved on 10 Dec) must never cost the run its LLM.
                if endpoint.name == "vsr":
                    self._vsr_resting_until = self._clock().timestamp() + self._vsr_rest_s
                log.warning(
                    "llm_fallback %s", json.dumps({"from": endpoint.name, "purpose": purpose})
                )
                continue
            return self._unmask(answer, mapping)
        raise LlmUnavailable("No LLM endpoint answered")  # pragma: no cover - last one raises

    async def _call(
        self,
        endpoint: Endpoint,
        messages: list[ChatMessage],
        schema: type[BaseModel] | None,
        purpose: str,
        run_id: str | None,
        tier: Tier,
        fallback_left: bool,
    ) -> BaseModel | str:
        """Call one endpoint with budget, retries and a usage record."""
        model = endpoint.model(tier)
        started = time.monotonic()
        attempts = 0
        ok = False
        error: str | None = None
        try:
            if endpoint.name == "saia":
                await self._wait_for_budget(endpoint)
            while True:
                attempts += 1
                try:
                    async with self._slots[endpoint.name]:
                        answer = await self._backend.complete(
                            endpoint, model, messages, schema, purpose
                        )
                    ok = True
                    return answer
                except LlmTransientError as exc:
                    error = str(exc)
                    if fallback_left:
                        raise
                    if attempts > self._retries:
                        name = DISPLAY[endpoint.name]
                        raise LlmUnavailable(
                            f"{name} did not answer after {attempts} tries ({exc})"
                        ) from exc
                    backoff = float(2 ** (attempts - 1))
                    wait = exc.retry_after if exc.retry_after is not None else backoff
                    await self._sleep(min(wait, self._max_wait_s))
                    if endpoint.name == "saia":
                        await self._wait_for_budget(endpoint)
                except (LlmRequestError, ValidationError) as exc:
                    error = str(exc).splitlines()[0]
                    if fallback_left:
                        raise
                    raise LlmUnavailable(
                        f"{DISPLAY[endpoint.name]} could not answer: {error}"
                    ) from exc
        finally:
            await self._recorder.record(
                LlmCallRecord(
                    run_id=run_id,
                    purpose=purpose,
                    endpoint=endpoint.name,
                    model=model,
                    ok=ok,
                    attempts=attempts,
                    latency_ms=int((time.monotonic() - started) * 1000),
                    error=error,
                    at=self._clock(),
                    request_preview=_preview(messages),
                )
            )

    async def _wait_for_budget(self, endpoint: Endpoint) -> None:
        """Sleep until SAIA's budget has a slot, or give up with a clear reason."""
        waited = 0.0
        while (wait := await self._limiter.reserve(endpoint.api_key)) > 0:
            if waited + wait > self._max_wait_s:
                minutes = max(1, round(wait / 60))
                raise LlmUnavailable(
                    f"SAIA request budget is used up for now; next free slot in about {minutes} min"
                )
            await self._sleep(wait)
            waited += wait

    def _unmask(self, answer: BaseModel | str, mapping: dict[str, str]) -> BaseModel | str:
        if not mapping:
            return answer
        if isinstance(answer, str):
            return self._masker.unmask(answer, mapping)
        return type(answer).model_validate(self._unmask_value(answer.model_dump(), mapping))

    def _unmask_value(self, value: Any, mapping: dict[str, str]) -> Any:
        if isinstance(value, str):
            return self._masker.unmask(value, mapping)
        if isinstance(value, list):
            return [self._unmask_value(v, mapping) for v in value]
        if isinstance(value, dict):
            return {k: self._unmask_value(v, mapping) for k, v in value.items()}
        return value


def _preview(masked: list[ChatMessage]) -> str | None:
    """The data part of a masked request (user messages), cut to PREVIEW_CHARS."""
    text = "\n\n".join(m.content for m in masked if m.role == "user").strip()
    if not text:
        return None
    return text if len(text) <= PREVIEW_CHARS else text[:PREVIEW_CHARS] + "…"


# --------------------------------------------------------------------- factory


def configured_endpoints(settings: Settings) -> dict[str, Endpoint | None]:
    """Endpoints that have the settings they need (keys never logged)."""
    saia = settings.saia_api_key.get_secret_value()
    vsr = settings.vsr_api_key.get_secret_value()
    return {
        "saia": Endpoint(
            "saia",
            settings.saia_base_url,
            saia,
            settings.saia_model_planner,
            settings.saia_model_fast,
            settings.saia_max_parallel,
        )
        if saia
        else None,
        "vsr": Endpoint(
            "vsr",
            settings.vsr_base_url,
            vsr,
            settings.vsr_model,
            settings.vsr_model,
            settings.vsr_max_parallel,
        )
        if vsr and settings.vsr_base_url
        else None,
        "ollama": Endpoint(
            "ollama",
            settings.ollama_base_url,
            "ollama",
            settings.ollama_model,
            settings.ollama_model,
            1,
        )
        if settings.ollama_base_url
        else None,
    }


def build_router(
    settings: Settings,
    *,
    backend: ChatBackend | None = None,
    counters: CounterStore | None = None,
    masker: Masker | None = None,
    recorder: UsageRecorder | None = None,
) -> LlmRouter:
    """Router for this process. Without `counters` the budget is kept in memory only."""
    from kyudo_api.llm.fake import FakeBackend
    from kyudo_api.llm.openai_backend import OpenAICompatibleBackend

    if backend is None:
        backend = (
            FakeBackend()
            if settings.llm_mode == "fake"
            else OpenAICompatibleBackend(structured_method=settings.saia_structured_method)
        )
    endpoints = configured_endpoints(settings)
    return LlmRouter(
        mode=settings.llm_mode,
        saia=endpoints["saia"],
        vsr=endpoints["vsr"],
        ollama=endpoints["ollama"],
        backend=backend,
        limiter=RateLimiter(counters or MemoryCounterStore(time.time), Limits(), time.time),
        masker=masker or IdentityMasker(),
        recorder=recorder or LogRecorder(),
        clock=lambda: datetime.now(UTC),
        sleep=asyncio.sleep,
        vsr_window=settings.vsr_window,
        vsr_exceptions=settings.vsr_window_exceptions,
    )


_router: LlmRouter | None = None


def set_router(router: LlmRouter | None) -> None:
    """Install the process-wide router (app and worker start-up; tests)."""
    global _router
    _router = router


def get_router() -> LlmRouter:
    """The process-wide router, built from settings on first use."""
    global _router
    if _router is None:
        from kyudo_api.config import get_settings

        _router = build_router(get_settings())
    return _router


async def complete_structured[T: BaseModel](
    messages: list[ChatMessage],
    schema: type[T],
    *,
    purpose: str,
    run_id: str | None,
    tier: Tier = "fast",
) -> T:
    """Answer as `schema` through the process-wide router."""
    return await get_router().complete_structured(
        messages, schema, purpose=purpose, run_id=run_id, tier=tier
    )


async def complete_text(
    messages: list[ChatMessage], *, purpose: str, run_id: str | None, tier: Tier = "fast"
) -> str:
    """Answer in plain text through the process-wide router."""
    return await get_router().complete_text(messages, purpose=purpose, run_id=run_id, tier=tier)
