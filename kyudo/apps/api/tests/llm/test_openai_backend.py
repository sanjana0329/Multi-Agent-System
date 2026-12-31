"""The OpenAI-compatible backend turns HTTP answers into text, models or typed errors."""

import json
from typing import Any

import httpx
import pytest
from pydantic import BaseModel

from kyudo_api.llm.errors import LlmRequestError, LlmTransientError
from kyudo_api.llm.openai_backend import OpenAICompatibleBackend
from kyudo_api.llm.router import ChatMessage, Endpoint

SAIA = Endpoint("saia", "https://chat-ai.example.org/v1", "saia-key", "planner-m", "fast-m", 3)
ASK = [ChatMessage("user", "Who presents?")]


class AgendaLine(BaseModel):
    text: str
    owner: str


def completion(message: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": "chatcmpl-1",
        "object": "chat.completion",
        "created": 1797240000,
        "model": "fast-m",
        "choices": [{"index": 0, "message": message, "finish_reason": "stop"}],
        "usage": {"prompt_tokens": 12, "completion_tokens": 8, "total_tokens": 20},
    }


def backend_answering(
    status: int, body: dict[str, Any], headers: dict[str, str] | None = None
) -> tuple[OpenAICompatibleBackend, list[httpx.Request]]:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(status, json=body, headers=headers or {})

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    return OpenAICompatibleBackend(http_client=client), seen


async def test_text_answer_is_returned_and_sent_to_the_endpoint_url() -> None:
    backend, seen = backend_answering(
        200, completion({"role": "assistant", "content": "P3 presents."})
    )
    answer = await backend.complete(SAIA, "fast-m", ASK, None, "plan")
    assert answer == "P3 presents."
    assert str(seen[0].url) == "https://chat-ai.example.org/v1/chat/completions"
    assert seen[0].headers["authorization"] == "Bearer saia-key"
    assert json.loads(seen[0].content)["model"] == "fast-m"


async def test_tool_call_answer_becomes_the_schema() -> None:
    tool_call = {
        "id": "call_1",
        "type": "function",
        "function": {"name": "AgendaLine", "arguments": '{"text": "Abstract", "owner": "P3"}'},
    }
    backend, _ = backend_answering(
        200, completion({"role": "assistant", "content": None, "tool_calls": [tool_call]})
    )
    answer = await backend.complete(SAIA, "fast-m", ASK, AgendaLine, "agenda")
    assert answer == AgendaLine(text="Abstract", owner="P3")


async def test_rate_limit_is_transient_with_the_servers_retry_after() -> None:
    backend, _ = backend_answering(
        429, {"error": {"message": "Too many requests"}}, {"retry-after": "7"}
    )
    with pytest.raises(LlmTransientError) as info:
        await backend.complete(SAIA, "fast-m", ASK, None, "plan")
    assert info.value.retry_after == 7


async def test_wrong_key_is_a_permanent_error() -> None:
    backend, _ = backend_answering(401, {"error": {"message": "Invalid API key"}})
    with pytest.raises(LlmRequestError, match="rejected the API key"):
        await backend.complete(SAIA, "fast-m", ASK, None, "plan")


async def test_server_error_is_transient() -> None:
    backend, _ = backend_answering(503, {"error": {"message": "overloaded"}})
    with pytest.raises(LlmTransientError):
        await backend.complete(SAIA, "fast-m", ASK, None, "plan")
