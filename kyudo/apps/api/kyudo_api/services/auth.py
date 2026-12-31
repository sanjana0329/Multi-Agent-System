"""Invite-only sign-in: e-mail and password, a session cookie, a lock after too many guesses.

The cookie holds a random token; the server keeps only its SHA-256 hash (in Redis), so a copy
of the session store opens no account. Sign-out deletes the session at once.
"""

import hashlib
import secrets
from dataclasses import dataclass
from functools import cache
from typing import Protocol

from redis.asyncio import Redis

from kyudo_api.contracts import CurrentUser
from kyudo_api.services.errors import UserFacingError
from kyudo_api.services.passwords import hash_password, verify_password

SESSION_COOKIE = "kyudo_session"
MAX_FAILURES_PER_EMAIL = 5
MAX_FAILURES_PER_ADDRESS = 20
LOCK_SECONDS = 15 * 60

WRONG = "This e-mail and password do not match."
LOCKED = "Too many sign-in attempts. Please wait 15 minutes and try again."
NO_GROUP = "This account is not in a research group yet. Please ask the group's owner."
SIGNED_OUT = "Please sign in to use Kyudo."


class AuthError(UserFacingError):
    """A refused sign-in or a request without a valid session."""


@dataclass(frozen=True)
class Credentials:
    """What the sign-in check needs about one account."""

    user_id: str
    password_hash: str


@dataclass(frozen=True)
class SignedInUser:
    """The person behind a session, with the one group their runs belong to."""

    id: str
    email: str
    display_name: str
    group_slug: str
    group_name: str

    def public(self) -> CurrentUser:
        """What the web app may show (no ids, no password data)."""
        return CurrentUser(
            email=self.email, display_name=self.display_name, group_name=self.group_name
        )


class UserDirectory(Protocol):
    """Accounts (Postgres in the app, a dict in tests)."""

    async def credentials(self, email: str) -> Credentials | None:
        """The account with this lower-case e-mail, if any."""
        ...

    async def signed_in(self, user_id: str) -> SignedInUser | None:
        """The account with its group; None if it is gone or in no group."""
        ...


class SessionStore(Protocol):
    """Session hashes and the account they belong to, each with a lifetime."""

    async def save(self, key: str, user_id: str, seconds: int) -> None:
        """Keep a session for `seconds`."""
        ...

    async def find(self, key: str) -> str | None:
        """The account of a living session."""
        ...

    async def delete(self, key: str) -> None:
        """End a session (no error if it is already gone)."""
        ...


class AttemptCounter(Protocol):
    """Failed sign-ins per e-mail and per address, forgotten after a while."""

    async def count(self, key: str) -> int:
        """Failures counted for this key."""
        ...

    async def add(self, key: str, seconds: int) -> None:
        """Count one failure; the count ends `seconds` after the first one."""
        ...

    async def clear(self, key: str) -> None:
        """Forget the failures of this key."""
        ...


def normalise_email(email: str) -> str:
    """E-mails are compared without spaces and case."""
    return email.strip().lower()


def session_key(token: str) -> str:
    """The stored form of a session cookie."""
    return hashlib.sha256(token.encode()).hexdigest()


@cache
def _stand_in_hash() -> str:
    """Checked for unknown e-mails, so a wrong e-mail takes as long as a wrong password."""
    return hash_password(secrets.token_urlsafe(16))


async def log_in(
    users: UserDirectory,
    sessions: SessionStore,
    attempts: AttemptCounter,
    *,
    email: str,
    password: str,
    address: str,
    seconds: int,
) -> tuple[str, SignedInUser]:
    """Check the password and open a session; returns the cookie token and the person."""
    email_key, address_key = f"email:{normalise_email(email)}", f"address:{address}"
    if (
        await attempts.count(email_key) >= MAX_FAILURES_PER_EMAIL
        or await attempts.count(address_key) >= MAX_FAILURES_PER_ADDRESS
    ):
        raise AuthError(LOCKED, 429)
    found = await users.credentials(normalise_email(email))
    matches = verify_password(found.password_hash if found else _stand_in_hash(), password)
    if found is None or not matches:
        await attempts.add(email_key, LOCK_SECONDS)
        await attempts.add(address_key, LOCK_SECONDS)
        raise AuthError(WRONG, 401)
    await attempts.clear(email_key)
    user = await users.signed_in(found.user_id)
    if user is None:
        raise AuthError(NO_GROUP, 403)
    token = secrets.token_urlsafe(32)
    await sessions.save(session_key(token), user.id, seconds)
    return token, user


async def signed_in_user(
    users: UserDirectory, sessions: SessionStore, token: str | None
) -> SignedInUser:
    """The person behind a session cookie; 401 without a living session."""
    user_id = await sessions.find(session_key(token)) if token else None
    user = await users.signed_in(user_id) if user_id else None
    if user is None:
        raise AuthError(SIGNED_OUT, 401)
    return user


async def log_out(sessions: SessionStore, token: str | None) -> None:
    """End the session of this cookie, if there is one."""
    if token:
        await sessions.delete(session_key(token))


class RedisSessionStore:
    """Sessions in Redis; each key expires on its own."""

    def __init__(self, redis: Redis) -> None:
        """Use the app's Redis client."""
        self._redis = redis

    async def save(self, key: str, user_id: str, seconds: int) -> None:
        """Keep a session for `seconds`."""
        await self._redis.set(f"kyudo:session:{key}", user_id, ex=seconds)

    async def find(self, key: str) -> str | None:
        """The account of a living session."""
        value = await self._redis.get(f"kyudo:session:{key}")
        return value.decode() if isinstance(value, bytes) else value

    async def delete(self, key: str) -> None:
        """End a session."""
        await self._redis.delete(f"kyudo:session:{key}")


class RedisAttemptCounter:
    """Failed sign-ins in Redis, in a window that starts with the first failure."""

    def __init__(self, redis: Redis) -> None:
        """Use the app's Redis client."""
        self._redis = redis

    async def count(self, key: str) -> int:
        """Failures counted for this key."""
        value = await self._redis.get(f"kyudo:signin:{key}")
        return int(value) if value else 0

    async def add(self, key: str, seconds: int) -> None:
        """Count one failure; the window starts with the first."""
        name = f"kyudo:signin:{key}"
        if await self._redis.incr(name) == 1:
            await self._redis.expire(name, seconds)

    async def clear(self, key: str) -> None:
        """Forget the failures of this key."""
        await self._redis.delete(f"kyudo:signin:{key}")
