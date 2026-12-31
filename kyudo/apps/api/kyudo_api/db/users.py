"""Accounts on Postgres: the sign-in lookup and invitations (there is no self sign-up)."""

import uuid
from dataclasses import dataclass
from typing import Literal

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from kyudo_api.db.models import Group, Membership, User
from kyudo_api.services.auth import Credentials, SignedInUser, normalise_email
from kyudo_api.services.passwords import hash_password

Role = Literal["owner", "member"]


class SqlUserDirectory:
    """UserDirectory on the users, memberships and groups tables."""

    def __init__(self, sessions: async_sessionmaker[AsyncSession]) -> None:
        """Use the process's session factory."""
        self._sessions = sessions

    async def credentials(self, email: str) -> Credentials | None:
        """The account with this e-mail (any case)."""
        query = select(User.id, User.password_hash).where(func.lower(User.email) == email)
        async with self._sessions() as session:
            row = (await session.execute(query)).first()
        return Credentials(str(row.id), row.password_hash) if row else None

    async def signed_in(self, user_id: str) -> SignedInUser | None:
        """The account with its group (the owned one first if there are several)."""
        try:
            key = uuid.UUID(user_id)
        except ValueError:
            return None
        query = (
            select(User, Group)
            .join(Membership, Membership.user_id == User.id)
            .join(Group, Group.id == Membership.group_id)
            .where(User.id == key)
            .order_by(Membership.role.desc(), Group.slug)  # "owner" sorts after "member"
            .limit(1)
        )
        async with self._sessions() as session:
            row = (await session.execute(query)).first()
        if row is None:
            return None
        user, group = row
        return SignedInUser(str(user.id), user.email, user.display_name, group.slug, group.name)


@dataclass(frozen=True)
class Invitation:
    """The result of an invitation: was the account new, and its group."""

    created: bool
    group_name: str


class UnknownGroupError(LookupError):
    """The invitation names a group that does not exist."""


async def invite_user(
    sessions: async_sessionmaker[AsyncSession],
    *,
    email: str,
    name: str,
    group_slug: str,
    role: Role,
    password: str,
) -> Invitation:
    """Create the account in the group, or give an existing one this new password."""
    address = normalise_email(email)
    async with sessions() as session:
        group = await session.scalar(select(Group).where(Group.slug == group_slug))
        if group is None:
            raise UnknownGroupError(group_slug)
        user = await session.scalar(select(User).where(func.lower(User.email) == address))
        created = user is None
        if user is None:
            user = User(email=address, display_name=name.strip())
            session.add(user)
        user.password_hash = hash_password(password)
        await session.flush()
        membership = await session.get(Membership, (user.id, group.id))
        if membership is None:
            session.add(Membership(user_id=user.id, group_id=group.id, role=role))
        await session.commit()
        return Invitation(created=created, group_name=group.name)
