"""LangGraph checkpoints in Postgres (the graph can pause for approval and survive restarts)."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver

from kyudo_api.graph.state import checkpoint_serde


def psycopg_url(database_url: str) -> str:
    """LangGraph uses psycopg, so drop SQLAlchemy's '+asyncpg' driver suffix."""
    return database_url.replace("postgresql+asyncpg://", "postgresql://", 1)


@asynccontextmanager
async def open_checkpointer(database_url: str) -> AsyncIterator[AsyncPostgresSaver]:
    """Open a checkpointer for the graph (one per process)."""
    url = psycopg_url(database_url)
    async with AsyncPostgresSaver.from_conn_string(url, serde=checkpoint_serde()) as saver:
        yield saver


async def setup_checkpointer(database_url: str) -> None:
    """Create or upgrade LangGraph's checkpoint tables (safe to run every start)."""
    async with open_checkpointer(database_url) as saver:
        await saver.setup()


if __name__ == "__main__":
    import asyncio

    from kyudo_api.config import get_settings

    asyncio.run(setup_checkpointer(get_settings().database_url))
    print("LangGraph checkpoint tables are ready.")
