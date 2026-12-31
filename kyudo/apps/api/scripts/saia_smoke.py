"""SAIA smoke test: one structured (tool) call through the Kyudo router.

    uv run python scripts/saia_smoke.py               # one call with SAIA_MODEL_FAST
    uv run python scripts/saia_smoke.py --planner     # one call with SAIA_MODEL_PLANNER
    uv run python scripts/saia_smoke.py --list-models # models for this key and whether they run now

Reads SAIA_API_KEY etc. from kyudo/.env. Prints the model, latency and the JSON answer;
never prints the key. The prompt contains only fictional demo text.
"""

import argparse
import asyncio
import json
import sys
import time

import httpx
from pydantic import BaseModel, Field

from kyudo_api.config import Settings
from kyudo_api.llm.errors import LlmUnavailable
from kyudo_api.llm.router import ChatMessage, build_router


class SmokeAnswer(BaseModel):
    """What we ask SAIA to return."""

    agenda_item: str = Field(description="One short agenda line for the meeting")
    due_day: str = Field(description="Weekday and date, like 'Fri 18 Dec'")
    confidence: float = Field(ge=0, le=1, description="How sure you are, 0..1")


PROMPT = [
    ChatMessage("system", "You prepare research-group meetings. Answer only with the tool."),
    ChatMessage(
        "user",
        "Issue #14 'Fix SSE reconnect' is due on Friday 18 December 2026. "
        "Write one agenda line for Thursday's meeting.",
    ),
]


async def list_models(settings: Settings) -> int:
    """Print the model ids this key may use."""
    async with httpx.AsyncClient(timeout=30) as client:
        response = await client.get(
            f"{settings.saia_base_url}/models",
            headers={"Authorization": f"Bearer {settings.saia_api_key.get_secret_value()}"},
        )
    if response.status_code != 200:
        print(f"SAIA answered HTTP {response.status_code} for /models", file=sys.stderr)
        return 1
    # SAIA lists every model it knows; "status" says whether it runs right now.
    for entry in sorted(response.json().get("data", []), key=lambda m: m["id"]):
        status = entry.get("status", "")
        print(f"{entry['id']:<40} {status}".rstrip())
    return 0


async def main() -> int:
    """Run the smoke test."""
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--planner", action="store_true", help="use SAIA_MODEL_PLANNER")
    parser.add_argument("--list-models", action="store_true", help="list available models")
    args = parser.parse_args()

    settings = Settings(llm_mode="saia")
    if not settings.saia_api_key.get_secret_value():
        print("SAIA_API_KEY is not set. Add it to kyudo/.env first.", file=sys.stderr)
        return 2
    if args.list_models:
        return await list_models(settings)
    model = settings.saia_model_planner if args.planner else settings.saia_model_fast
    if not model:
        name = "SAIA_MODEL_PLANNER" if args.planner else "SAIA_MODEL_FAST"
        print(f"{name} is not set. Run with --list-models and pick one.", file=sys.stderr)
        return 2

    router = build_router(settings)
    started = time.monotonic()
    try:
        answer = await router.complete_structured(
            PROMPT,
            SmokeAnswer,
            purpose="smoke",
            run_id=None,
            tier="planner" if args.planner else "fast",
        )
    except LlmUnavailable as exc:
        print(f"Smoke test failed for model {model}: {exc}", file=sys.stderr)
        return 1
    result = {
        "endpoint": "saia",
        "model": model,
        "latency_ms": int((time.monotonic() - started) * 1000),
        "answer": answer.model_dump(),
    }
    print(json.dumps(result, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
