"""Database integration: run with KYUDO_INTEGRATION=1 and DATABASE_URL pointing at Postgres."""

from datetime import UTC, datetime, timedelta

import pytest
from cryptography.fernet import Fernet
from sqlalchemy import delete, func, select, text, update

from kyudo_api.config import Settings
from kyudo_api.db.checkpoint import setup_checkpointer
from kyudo_api.db.crypto import TokenCipher
from kyudo_api.db.models import Connection, Group, LlmCall, Membership, User
from kyudo_api.db.seed import seed
from kyudo_api.db.session import make_engine, make_sessionmaker
from kyudo_api.db.usage import DbUsageRecorder, SqlLlmCallLog
from kyudo_api.llm.router import LlmCallRecord

pytestmark = pytest.mark.integration


def settings() -> Settings:
    return Settings(
        _env_file=None,
        demo_user_password="demo-password-1",
        admin_email="admin@example.org",
        admin_name="Admin (test)",
        admin_password="admin-password-1",
        gitlab_token="glpat-test-token",
        gitlab_project_id="4711",
    )


async def test_seed_twice_gives_one_demo_group_with_two_members_and_a_sealed_token() -> None:
    s = settings()
    engine = make_engine(s.database_url)
    sessions = make_sessionmaker(engine)
    cipher = TokenCipher(Fernet.generate_key().decode())
    async with sessions() as session:  # a token sealed by an earlier run used another key
        await session.execute(update(Connection).values(token_encrypted=None))
        await session.commit()
    for _ in range(2):
        async with sessions() as session:
            await seed(session, s, cipher)
    async with sessions() as session:
        assert await session.scalar(select(func.count()).select_from(Group)) == 1
        emails = set(await session.scalars(select(User.email)))
        assert {"demo@example.org", "admin@example.org"} <= emails
        assert await session.scalar(select(func.count()).select_from(Membership)) == 2
        connection = await session.scalar(select(Connection).where(Connection.kind == "gitlab"))
        assert connection is not None and connection.token_encrypted is not None
        assert cipher.decrypt(connection.token_encrypted) == "glpat-test-token"
    await engine.dispose()


async def test_usage_recorder_stores_a_row_without_prompt_text() -> None:
    engine = make_engine(settings().database_url)
    recorder = DbUsageRecorder(make_sessionmaker(engine))
    await recorder.record(
        LlmCallRecord(
            run_id=None,
            purpose="smoke-test",
            endpoint="fake",
            model="fake-fast",
            ok=True,
            attempts=1,
            latency_ms=5,
            error=None,
            at=datetime(2026, 12, 14, tzinfo=UTC),
        )
    )
    async with make_sessionmaker(engine)() as session:
        row = await session.scalar(select(LlmCall).where(LlmCall.purpose == "smoke-test"))
        assert row is not None and row.ok
    await engine.dispose()


async def test_the_panel_reads_back_a_runs_calls_with_their_masked_preview() -> None:
    engine = make_engine(settings().database_url)
    sessions = make_sessionmaker(engine)
    recorder, log = DbUsageRecorder(sessions), SqlLlmCallLog(sessions)
    at = datetime(2026, 12, 14, 9, 30, tzinfo=UTC)
    for seconds, purpose, endpoint, attempts in [
        (20, "meeting_agenda", "saia", 2),
        (5, "communication_emails", "vsr", 1),
        (90, "coordinator_plan", "saia", 1),
    ]:
        await recorder.record(
            LlmCallRecord(
                run_id="run-paneltest",
                purpose=purpose,
                endpoint=endpoint,
                model="m",
                ok=True,
                attempts=attempts,
                latency_ms=10,
                error=None,
                at=at - timedelta(seconds=seconds),
                request_preview=f"P3 asks for {purpose}",
            )
        )

    calls = await log.calls_for_run("run-paneltest")
    used = await log.endpoint_attempts_since("saia", at - timedelta(minutes=1))

    assert [c.purpose for c in calls] == [
        "coordinator_plan",
        "meeting_agenda",
        "communication_emails",
    ]
    assert calls[1].request_preview == "P3 asks for meeting_agenda"
    assert calls[1].at == at - timedelta(seconds=20)
    assert used == 2  # the agenda call's two tries; the plan is older, the e-mails went to VSR
    async with sessions() as session:
        await session.execute(delete(LlmCall).where(LlmCall.run_id == "run-paneltest"))
        await session.commit()
    await engine.dispose()


async def test_langgraph_checkpoint_tables_are_created() -> None:
    s = settings()
    await setup_checkpointer(s.database_url)
    engine = make_engine(s.database_url)
    async with engine.connect() as conn:
        names = set(
            (
                await conn.execute(
                    text("SELECT tablename FROM pg_tables WHERE schemaname='public'")
                )
            ).scalars()
        )
    assert {"checkpoints", "checkpoint_blobs", "checkpoint_writes"} <= names
    await engine.dispose()
