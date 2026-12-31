"""The database schema has every table the phase plan needs, with guarded values."""

from sqlalchemy import CheckConstraint, DateTime

from kyudo_api.db.models import Base

TABLES = {
    "users",
    "groups",
    "memberships",
    "connections",
    "runs",
    "run_events",
    "drafts",
    "approvals",
    "audit_log",
    "llm_calls",
    "qr_items",
    "chunks",
}


def checks(table: str) -> str:
    return " ".join(
        str(c.sqltext)
        for c in Base.metadata.tables[table].constraints
        if isinstance(c, CheckConstraint)
    )


def test_every_planned_table_exists() -> None:
    assert set(Base.metadata.tables) == TABLES


def test_run_status_is_limited_to_the_life_cycle() -> None:
    for status in ("queued", "running", "awaiting_approval", "done", "failed"):
        assert f"'{status}'" in checks("runs")
    assert "endpoint_used" in Base.metadata.tables["runs"].columns


def test_connection_tokens_are_stored_only_encrypted() -> None:
    columns = set(Base.metadata.tables["connections"].columns.keys())
    assert "token_encrypted" in columns
    assert "token" not in columns


def test_drafts_are_stored_as_jsonb() -> None:
    assert Base.metadata.tables["drafts"].columns["content"].type.__class__.__name__ == "JSONB"


def test_chunks_have_an_optional_1024_dimension_vector() -> None:
    embedding = Base.metadata.tables["chunks"].columns["embedding"]
    assert embedding.nullable
    assert getattr(embedding.type, "dim", None) == 1024


def test_llm_calls_never_store_prompt_text() -> None:
    columns = set(Base.metadata.tables["llm_calls"].columns.keys())
    assert {"purpose", "endpoint", "model", "ok", "attempts", "latency_ms"} <= columns
    assert not columns & {"prompt", "messages", "content", "answer"}


def test_every_timestamp_is_timezone_aware() -> None:
    for table in Base.metadata.tables.values():
        for column in table.columns:
            if isinstance(column.type, DateTime):
                assert column.type.timezone, f"{table.name}.{column.name} needs timezone=True"


def test_a_run_keeps_the_coordinators_plan() -> None:
    assert "plan" in Base.metadata.tables["runs"].columns
