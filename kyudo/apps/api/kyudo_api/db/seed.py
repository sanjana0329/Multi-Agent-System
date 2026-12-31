"""Seed data: the demo group, the demo user, an admin, and the demo GitLab connection.

Idempotent: running it again changes nothing. Real people's details never live in code;
the admin comes from ADMIN_EMAIL / ADMIN_NAME / ADMIN_PASSWORD in kyudo/.env.

    uv run python -m kyudo_api.db.seed
"""

import asyncio
import logging

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from kyudo_api.config import Settings, get_settings
from kyudo_api.db.crypto import TokenCipher
from kyudo_api.db.models import Connection, Group, Membership, User
from kyudo_api.db.session import make_engine, make_sessionmaker
from kyudo_api.services.passwords import hash_password

log = logging.getLogger("kyudo.seed")
DEMO_GROUP = ("vsr-demo", "Demo research group")


async def _user(session: AsyncSession, email: str, name: str, password: str, admin: bool) -> User:
    """Find or create a user; an existing password is never overwritten."""
    user = await session.scalar(select(User).where(User.email == email.lower()))
    if user is None:
        user = User(
            email=email.lower(),
            display_name=name,
            password_hash=hash_password(password),
            is_admin=admin,
        )
        session.add(user)
        await session.flush()
    return user


async def seed(session: AsyncSession, settings: Settings, cipher: TokenCipher | None) -> None:
    """Create the demo data if it is missing."""
    group = await session.scalar(select(Group).where(Group.slug == DEMO_GROUP[0]))
    if group is None:
        group = Group(slug=DEMO_GROUP[0], name=DEMO_GROUP[1])
        session.add(group)
        await session.flush()

    people: list[tuple[User, str]] = []
    demo_password = settings.demo_user_password.get_secret_value()
    if demo_password:
        demo = await _user(
            session, settings.demo_user_email, "Demo professor", demo_password, False
        )
        people.append((demo, "member"))
    else:
        log.warning("DEMO_USER_PASSWORD is empty: demo user not created")
    admin_password = settings.admin_password.get_secret_value()
    if settings.admin_email and admin_password:
        admin = await _user(
            session, settings.admin_email, settings.admin_name, admin_password, True
        )
        people.append((admin, "owner"))

    for user, role in people:
        exists = await session.get(Membership, (user.id, group.id))
        if exists is None:
            session.add(Membership(user_id=user.id, group_id=group.id, role=role))

    gitlab = await session.scalar(
        select(Connection).where(Connection.group_id == group.id, Connection.kind == "gitlab")
    )
    token = settings.gitlab_token.get_secret_value()
    if gitlab is None:
        gitlab = Connection(
            group_id=group.id,
            kind="gitlab",
            label="Demo GitLab project",
            config={
                "base_url": settings.gitlab_url,
                "project_id": settings.gitlab_project_id,
                "mode": "live" if token else "fixture",
            },
        )
        session.add(gitlab)
    if token and cipher is not None and gitlab.token_encrypted is None:
        gitlab.token_encrypted = cipher.encrypt(token)
        gitlab.config = {**gitlab.config, "mode": "live"}
    await session.commit()


async def main() -> None:
    """Seed the database named by DATABASE_URL."""
    logging.basicConfig(level=logging.INFO)
    settings = get_settings()
    key = settings.fernet_key.get_secret_value()
    engine = make_engine(settings.database_url)
    async with make_sessionmaker(engine)() as session:
        await seed(session, settings, TokenCipher(key) if key else None)
    await engine.dispose()
    log.info("seed done")


if __name__ == "__main__":
    asyncio.run(main())
