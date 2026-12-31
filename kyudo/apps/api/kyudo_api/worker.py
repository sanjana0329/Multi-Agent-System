"""Background worker (arq): runs the agent graph outside the web process.

uv run arq kyudo_api.worker.WorkerSettings
"""

import logging
from contextlib import AsyncExitStack
from datetime import UTC, datetime
from typing import Any, ClassVar

import httpx
from arq.connections import RedisSettings
from redis.asyncio import Redis

from kyudo_api.config import allowed_recipients, get_settings
from kyudo_api.db.checkpoint import open_checkpointer
from kyudo_api.db.run_store import SqlRunStore
from kyudo_api.db.session import make_engine, make_sessionmaker
from kyudo_api.db.usage import DbUsageRecorder
from kyudo_api.graph.build import build_graph
from kyudo_api.graph.deps import EngineDeps
from kyudo_api.graph.sources import FixtureSources, group_people
from kyudo_api.kg.store import FusekiStore
from kyudo_api.llm.limits import RedisCounterStore
from kyudo_api.llm.masking import people_masker
from kyudo_api.llm.router import build_router, set_router
from kyudo_api.services import run_jobs
from kyudo_api.services.issue_tracker import make_issue_tracker
from kyudo_api.services.mailer import make_mailer
from kyudo_api.services.run_events import RedisEventStream, event_publisher

log = logging.getLogger("kyudo.worker")


def now() -> datetime:
    """The worker's clock (UTC)."""
    return datetime.now(UTC)


async def ping(ctx: dict[str, Any]) -> str:
    """Health job: proves the worker picks up jobs."""
    return "pong"


async def start_run(ctx: dict[str, Any], run_id: str) -> str | None:
    """Job: take a queued run to the approval pause."""
    return await run_jobs.execute_run(ctx["kyudo"], run_id)


async def resume_run(ctx: dict[str, Any], run_id: str) -> str | None:
    """Job: finish a decided run and send what was approved."""
    return await run_jobs.resume_run(ctx["kyudo"], run_id)


async def startup(ctx: dict[str, Any]) -> None:
    """Open the stores and build the engine: every LLM call is pseudonymised."""
    settings = get_settings()
    _show_kyudo_logs(settings.log_level)
    stack = AsyncExitStack()
    engine = make_engine(settings.database_url)
    redis = Redis.from_url(settings.redis_url)
    http = httpx.AsyncClient()
    stack.push_async_callback(http.aclose)
    ctx["engine"], ctx["redis"], ctx["stack"] = engine, redis, stack
    sessions = make_sessionmaker(engine)
    people = group_people()
    router = build_router(
        settings,
        counters=RedisCounterStore(redis),
        recorder=DbUsageRecorder(sessions),
        masker=people_masker(people),
    )
    set_router(router)
    saver = await stack.enter_async_context(open_checkpointer(settings.database_url))
    store, stream = SqlRunStore(sessions), RedisEventStream(redis)
    fuseki = FusekiStore(
        settings.fuseki_url,
        settings.fuseki_dataset,
        settings.fuseki_admin_password.get_secret_value(),
        http,
    )
    deps = EngineDeps(
        llm=router,
        sources=FixtureSources(now=now),
        people=people,
        publish=event_publisher(store, stream),
        store_findings=run_jobs.knowledge_graph_writer(fuseki),
        mailer=make_mailer(settings, people),
        issue_tracker=make_issue_tracker(settings),
        clock=now,
        allowed_recipients=allowed_recipients(settings, [person.email for person in people]),
    )
    ctx["kyudo"] = run_jobs.Engine(store, stream, build_graph(saver), deps)
    log.info("worker ready (LLM_MODE=%s)", settings.llm_mode)


def _show_kyudo_logs(level: str) -> None:
    """arq only sets up its own logger; Kyudo's lines (run failed, e-mail ready) need one too."""
    kyudo = logging.getLogger("kyudo")
    if not kyudo.handlers:
        handler = logging.StreamHandler()
        handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s"))
        kyudo.addHandler(handler)
        kyudo.propagate = False
    kyudo.setLevel(level)


async def shutdown(ctx: dict[str, Any]) -> None:
    """Close stores."""
    set_router(None)
    await ctx["stack"].aclose()
    await ctx["redis"].aclose()
    await ctx["engine"].dispose()


class WorkerSettings:
    """arq configuration."""

    functions: ClassVar[list[Any]] = [ping, start_run, resume_run]
    on_startup = startup
    on_shutdown = shutdown
    redis_settings = RedisSettings.from_dsn(get_settings().redis_url)
    max_jobs = 4
    job_timeout = 600
