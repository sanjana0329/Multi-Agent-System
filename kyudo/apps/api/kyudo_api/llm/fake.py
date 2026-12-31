"""Deterministic fake LLM for tests, CI and offline demos (LLM_MODE=fake).

Answers are scripted per purpose. A list plays its answers in order and then repeats the
last one; an exception in the script is raised instead of answering. Every call is kept
in `calls` so tests can check what would have been sent.
"""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any

from pydantic import BaseModel, ValidationError

from kyudo_api.llm.errors import LlmRequestError

Answer = str | BaseModel | Mapping[str, Any] | Exception


@dataclass(frozen=True)
class FakeCall:
    """One request the fake received."""

    endpoint: str
    model: str
    purpose: str
    messages: list[Any]


class FakeBackend:
    """Scripted stand-in for an OpenAI-compatible chat endpoint."""

    def __init__(
        self,
        answers: Mapping[str, Answer | Sequence[Answer]] | None = None,
        fail_endpoints: Mapping[str, Exception] | None = None,
    ) -> None:
        """Script answers per purpose and failures per endpoint name."""
        self._answers = {
            purpose: list(a) if isinstance(a, list | tuple) else [a]
            for purpose, a in (answers or {}).items()
        }
        self._fail = dict(fail_endpoints or {})
        self.calls: list[FakeCall] = []

    async def complete(
        self,
        endpoint: Any,
        model: str,
        messages: list[Any],
        schema: type[BaseModel] | None,
        purpose: str,
    ) -> BaseModel | str:
        """Return the next scripted answer for `purpose`."""
        self.calls.append(FakeCall(endpoint.name, model, purpose, list(messages)))
        if endpoint.name in self._fail:
            raise self._fail[endpoint.name]
        script = self._answers.get(purpose)
        if not script:
            if schema is not None:
                raise LlmRequestError(f"no fake answer for {purpose!r}")
            return f"Fake answer for {purpose}."
        answer = script.pop(0) if len(script) > 1 else script[0]
        if isinstance(answer, Exception):
            raise answer
        if schema is None:
            return answer if isinstance(answer, str) else str(answer)
        try:
            if isinstance(answer, BaseModel):
                return schema.model_validate(answer.model_dump())
            return schema.model_validate(answer)
        except ValidationError as exc:
            raise LlmRequestError(f"fake answer for {purpose!r} does not fit the schema") from exc
