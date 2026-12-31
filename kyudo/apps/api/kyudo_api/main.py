"""FastAPI application: routers, stores and health checks.

uv run uvicorn kyudo_api.main:app --reload
"""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import httpx
from arq import create_pool
from arq.connections import RedisSettings
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from redis.asyncio import Redis
from sqlalchemy import text

from kyudo_api import __version__
from kyudo_api.config import get_settings
from kyudo_api.db.run_store import SqlRunStore
from kyudo_api.db.session import make_engine, make_sessionmaker
from kyudo_api.db.usage import SqlLlmCallLog
from kyudo_api.db.users import SqlUserDirectory
from kyudo_api.kg.store import FusekiStore, KgStoreError
from kyudo_api.routers import auth, health, people, qr, runs
from kyudo_api.services.auth import RedisAttemptCounter, RedisSessionStore
from kyudo_api.services.errors import UserFacingError
from kyudo_api.services.run_events import RedisEventStream
from kyudo_api.services.run_jobs import ArqQueue

log = logging.getLogger("kyudo.api")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Open the stores on start-up and close them on shutdown."""
    settings = get_settings()
    engine = make_engine(settings.database_url)
    redis = Redis.from_url(settings.redis_url)
    http = httpx.AsyncClient()
    fuseki = FusekiStore(
        settings.fuseki_url,
        settings.fuseki_dataset,
        settings.fuseki_admin_password.get_secret_value(),
        http,
    )
    jobs = await create_pool(RedisSettings.from_dsn(settings.redis_url))
    app.state.sessions = make_sessionmaker(engine)
    app.state.redis = redis
    app.state.fuseki = fuseki
    app.state.run_store = SqlRunStore(app.state.sessions)
    app.state.llm_calls = SqlLlmCallLog(app.state.sessions)
    app.state.job_queue = ArqQueue(jobs)
    app.state.event_stream = RedisEventStream(redis)
    app.state.user_directory = SqlUserDirectory(app.state.sessions)
    app.state.session_store = RedisSessionStore(redis)
    app.state.attempt_counter = RedisAttemptCounter(redis)

    async def postgres_ok() -> None:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))

    async def redis_ok() -> None:
        await redis.ping()

    app.state.ready_checks = {
        "postgres": postgres_ok,
        "redis": redis_ok,
        "fuseki": fuseki.check_dataset,
    }
    try:
        await fuseki.check_dataset()
    except KgStoreError as exc:
        log.warning("fuseki_not_ready %s", exc)
    yield
    await jobs.aclose()
    await http.aclose()
    await redis.aclose()
    await engine.dispose()


def create_app(*, start_stores: bool = True) -> FastAPI:
    """Build the app; `start_stores=False` gives a store-free app for tests."""
    app = FastAPI(
        title="Kyudo API",
        version=__version__,
        docs_url="/api/docs",
        redoc_url=None,
        openapi_url="/api/openapi.json",
        lifespan=lifespan if start_stores else None,
    )
    app.state.ready_checks = {}
    app.include_router(health.router)
    app.include_router(auth.router)
    app.include_router(people.router)
    app.include_router(qr.router)
    app.include_router(runs.router)
    app.add_exception_handler(UserFacingError, _refused)
    return app


async def _refused(request: Request, exc: Exception) -> JSONResponse:
    """A refused request: its plain-language message and fitting status."""
    error = (
        exc if isinstance(exc, UserFacingError) else UserFacingError("Something went wrong.", 500)
    )
    return JSONResponse({"detail": error.message}, status_code=error.status)


app = create_app()
