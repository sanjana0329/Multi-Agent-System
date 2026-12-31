"""LLM usage records in llm_calls: the worker writes them (a database problem never breaks
a run), the API reads them back for a run's "behind the scenes" panel."""

import logging
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from kyudo_api.db.models import LlmCall
from kyudo_api.llm.router import LlmCallRecord

log = logging.getLogger("kyudo.llm")


class DbUsageRecorder:
    """UsageRecorder that writes one row per routed LLM call."""

    def __init__(self, sessions: async_sessionmaker[AsyncSession]) -> None:
        """Use the app's session factory."""
        self._sessions = sessions

    async def record(self, call: LlmCallRecord) -> None:
        """Insert one usage row; log and continue if the database is unavailable."""
        try:
            async with self._sessions() as session:
                session.add(
                    LlmCall(
                        run_id=call.run_id,
                        purpose=call.purpose,
                        endpoint=call.endpoint,
                        model=call.model,
                        ok=call.ok,
                        attempts=call.attempts,
                        latency_ms=call.latency_ms,
                        error=call.error,
                        at=call.at,
                        request_preview=call.request_preview,
                    )
                )
                await session.commit()
        except SQLAlchemyError as exc:
            log.warning("llm_usage_not_recorded %s", type(exc).__name__)


class SqlLlmCallLog:
    """Reads llm_calls for the panel (LlmCallLog in services/llm_panel.py)."""

    def __init__(self, sessions: async_sessionmaker[AsyncSession]) -> None:
        """Use the app's session factory."""
        self._sessions = sessions

    async def calls_for_run(self, run_id: str) -> list[LlmCallRecord]:
        """The run's calls, oldest first."""
        query = select(LlmCall).where(LlmCall.run_id == run_id).order_by(LlmCall.at, LlmCall.id)
        async with self._sessions() as session:
            return [_record(row) for row in await session.scalars(query)]

    async def endpoint_attempts_since(self, endpoint: str, moment: datetime) -> int:
        """Tries sent to one server since a moment, over all runs."""
        query = select(func.coalesce(func.sum(LlmCall.attempts), 0)).where(
            LlmCall.endpoint == endpoint, LlmCall.at >= moment
        )
        async with self._sessions() as session:
            return int(await session.scalar(query) or 0)


def _record(row: LlmCall) -> LlmCallRecord:
    """One stored row as the router's record."""
    return LlmCallRecord(
        run_id=row.run_id,
        purpose=row.purpose,
        endpoint=row.endpoint,
        model=row.model,
        ok=row.ok,
        attempts=row.attempts,
        latency_ms=row.latency_ms,
        error=row.error,
        at=row.at,
        request_preview=row.request_preview,
    )
