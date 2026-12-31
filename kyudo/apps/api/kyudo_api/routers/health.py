"""Health endpoints: /api/health (liveness) and /api/health/ready (stores reachable)."""

import asyncio
import logging
from collections.abc import Awaitable, Callable
from typing import Annotated

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse

from kyudo_api import __version__
from kyudo_api.config import Settings, get_settings

router = APIRouter(prefix="/api/health", tags=["health"])
log = logging.getLogger("kyudo.health")
ReadyCheck = Callable[[], Awaitable[None]]


@router.get("")
async def health(settings: Annotated[Settings, Depends(get_settings)]) -> dict[str, str]:
    """The process is up, and which commit it runs (the CI deploy check waits for it)."""
    return {"status": "ok", "version": __version__, "commit": settings.kyudo_commit}


@router.get("/ready")
async def ready(request: Request) -> JSONResponse:
    """Every store answers within 3 seconds."""
    checks: dict[str, ReadyCheck] = getattr(request.app.state, "ready_checks", {})
    results: dict[str, str] = {}
    for name, check in checks.items():
        try:
            await asyncio.wait_for(check(), timeout=3)
            results[name] = "ok"
        except Exception as exc:
            log.warning("ready_check_failed %s %s", name, type(exc).__name__)
            results[name] = "unavailable"
    healthy = all(v == "ok" for v in results.values())
    return JSONResponse(
        {"status": "ok" if healthy else "degraded", "checks": results},
        status_code=200 if healthy else 503,
    )
