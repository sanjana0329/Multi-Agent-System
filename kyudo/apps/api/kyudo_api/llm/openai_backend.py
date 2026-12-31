"""OpenAI-compatible chat backend (SAIA, VSR server, Ollama) through LangChain's ChatOpenAI.

Retries live in the router, so the client itself never retries (max_retries=0). HTTP
failures become typed errors: temporary ones are retried, permanent ones are not.
"""

from typing import Any, Literal

import httpx
import openai
from langchain_openai import ChatOpenAI
from pydantic import BaseModel, SecretStr, ValidationError

from kyudo_api.llm.errors import LlmRequestError, LlmTransientError
from kyudo_api.llm.router import ChatMessage, Endpoint

StructuredMethod = Literal["function_calling", "json_schema", "json_mode"]


def _retry_after(exc: openai.APIStatusError) -> float | None:
    """Seconds from a Retry-After header, if the server sent one."""
    value = exc.response.headers.get("retry-after")
    try:
        return float(value) if value is not None else None
    except ValueError:
        return None


class OpenAICompatibleBackend:
    """Sends chat requests to any OpenAI-compatible endpoint."""

    def __init__(
        self,
        http_client: httpx.AsyncClient | None = None,
        structured_method: StructuredMethod = "function_calling",
        timeout_s: float = 90,
    ) -> None:
        """Optionally inject the HTTP client (tests) and the structured-output method."""
        self._http = http_client
        self._method: StructuredMethod = structured_method
        self._timeout_s = timeout_s

    def _chat(self, endpoint: Endpoint, model: str) -> ChatOpenAI:
        return ChatOpenAI(
            model=model,
            base_url=endpoint.base_url,
            api_key=SecretStr(endpoint.api_key),
            temperature=0,
            max_retries=0,
            timeout=self._timeout_s,
            http_async_client=self._http,
        )

    async def complete(
        self,
        endpoint: Endpoint,
        model: str,
        messages: list[ChatMessage],
        schema: type[BaseModel] | None,
        purpose: str,
    ) -> BaseModel | str:
        """Return text, or an instance of `schema` when one is given."""
        chat = self._chat(endpoint, model)
        prompt = [(m.role, m.content) for m in messages]
        try:
            if schema is None:
                reply = await chat.ainvoke(prompt)
                return reply.text if hasattr(reply, "text") else str(reply.content)
            structured: Any = chat.with_structured_output(schema, method=self._method)
            result = await structured.ainvoke(prompt)
            if result is None:
                raise LlmTransientError("the answer did not contain the expected structure")
            return schema.model_validate(result)
        except openai.RateLimitError as exc:
            raise LlmTransientError("rate limited (429)", retry_after=_retry_after(exc)) from exc
        except openai.AuthenticationError as exc:
            raise LlmRequestError(f"{endpoint.name} rejected the API key (401)") from exc
        except openai.PermissionDeniedError as exc:
            raise LlmRequestError(f"{endpoint.name} refused access (403)") from exc
        except openai.NotFoundError as exc:
            raise LlmRequestError(f"model {model!r} not found on {endpoint.name} (404)") from exc
        except openai.BadRequestError as exc:
            raise LlmRequestError(f"{endpoint.name} rejected the request (400)") from exc
        except openai.InternalServerError as exc:
            raise LlmTransientError(f"server error ({exc.status_code})") from exc
        except (openai.APITimeoutError, openai.APIConnectionError) as exc:
            raise LlmTransientError("no connection or timeout") from exc
        except openai.APIStatusError as exc:
            if exc.status_code >= 500:
                raise LlmTransientError(f"server error ({exc.status_code})") from exc
            raise LlmRequestError(f"{endpoint.name} answered HTTP {exc.status_code}") from exc
        except ValidationError as exc:
            raise LlmTransientError("the answer did not fit the expected structure") from exc
