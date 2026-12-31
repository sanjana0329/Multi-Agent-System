"""Accounts and sessions on the real stores (KYUDO_INTEGRATION=1, `make integration`):
invite, sign in, who am I, sign out, invite again."""

from collections.abc import AsyncIterator
from dataclasses import dataclass

import pytest
from redis.asyncio import Redis
from sqlalchemy import delete, func
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from kyudo_api.config import Settings
from kyudo_api.db.models import User
from kyudo_api.db.seed import seed
from kyudo_api.db.session import make_engine, make_sessionmaker
from kyudo_api.db.users import Invitation, SqlUserDirectory, UnknownGroupError, invite_user
from kyudo_api.services.auth import (
    AuthError,
    RedisAttemptCounter,
    RedisSessionStore,
    SignedInUser,
    log_in,
    log_out,
    signed_in_user,
)

pytestmark = pytest.mark.integration

EMAIL = "store-test@example.org"
ADDRESS = "203.0.113.5"


@dataclass
class World:
    db: async_sessionmaker[AsyncSession]
    users: SqlUserDirectory
    sessions: RedisSessionStore
    attempts: RedisAttemptCounter

    async def invite(self, password: str, group_slug: str = "vsr-demo") -> Invitation:
        return await invite_user(
            self.db,
            email="Store-Test@Example.org",
            name="Store Test",
            group_slug=group_slug,
            role="member",
            password=password,
        )

    async def sign_in(self, password: str) -> tuple[str, SignedInUser]:
        return await log_in(
            self.users,
            self.sessions,
            self.attempts,
            email=EMAIL,
            password=password,
            address=ADDRESS,
            seconds=60,
        )


@pytest.fixture
async def world() -> AsyncIterator[World]:
    settings = Settings(_env_file=None)  # DATABASE_URL and REDIS_URL come from `make integration`
    engine = make_engine(settings.database_url)
    db = make_sessionmaker(engine)
    redis = Redis.from_url(settings.redis_url)
    async with db() as session:
        await seed(session, settings, None)
    yield World(db, SqlUserDirectory(db), RedisSessionStore(redis), RedisAttemptCounter(redis))
    async with db() as session:
        await session.execute(delete(User).where(func.lower(User.email) == EMAIL))
        await session.commit()
    await redis.delete(f"kyudo:signin:email:{EMAIL}", f"kyudo:signin:address:{ADDRESS}")
    await redis.aclose()
    await engine.dispose()


async def test_an_invited_person_signs_in_and_out_on_the_real_stores(world: World) -> None:
    await world.invite("first-password-1")

    with pytest.raises(AuthError):
        await world.sign_in("guess")
    assert await world.attempts.count(f"email:{EMAIL}") == 1
    token, user = await world.sign_in("first-password-1")

    assert (user.email, user.group_slug, user.display_name) == (EMAIL, "vsr-demo", "Store Test")
    assert await world.attempts.count(f"email:{EMAIL}") == 0
    assert (await signed_in_user(world.users, world.sessions, token)).id == user.id
    await log_out(world.sessions, token)
    with pytest.raises(AuthError):
        await signed_in_user(world.users, world.sessions, token)


async def test_inviting_again_replaces_the_password_and_keeps_one_account(world: World) -> None:
    first = await world.invite("first-password-1")
    again = await world.invite("second-password-2")

    assert (first.created, again.created, again.group_name) == (True, False, "Demo research group")
    with pytest.raises(AuthError):
        await world.sign_in("first-password-1")
    await world.sign_in("second-password-2")
    with pytest.raises(UnknownGroupError):
        await world.invite("third-password-3", group_slug="no-such-group")
    assert await world.users.signed_in("not-a-uuid") is None
