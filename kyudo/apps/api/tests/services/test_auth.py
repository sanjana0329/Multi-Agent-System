"""Sign-in rules: invite-only accounts, one message for every wrong guess, a lock after
too many guesses, and sessions that end on sign-out."""

import pytest

from kyudo_api.services import auth, passwords
from kyudo_api.services.auth import (
    MAX_FAILURES_PER_ADDRESS,
    MAX_FAILURES_PER_EMAIL,
    AuthError,
    log_in,
    log_out,
    signed_in_user,
)
from tests.services.fakes import MemoryAttempts, MemorySessions, MemoryUsers

PASSWORD = "correct horse battery staple"
HOUR = 3600


@pytest.fixture
def users() -> MemoryUsers:
    users = MemoryUsers()
    users.add(
        "demo@example.org", "Demo professor", PASSWORD, group=("vsr-demo", "Demo research group")
    )
    users.add("guest@example.org", "Guest", PASSWORD, group=None)
    return users


async def sign_in(
    users: MemoryUsers,
    sessions: MemorySessions,
    attempts: MemoryAttempts,
    email: str = "demo@example.org",
    password: str = PASSWORD,
    address: str = "192.0.2.10",
) -> str:
    token, _ = await log_in(
        users, sessions, attempts, email=email, password=password, address=address, seconds=HOUR
    )
    return token


async def test_the_right_password_opens_a_session_for_the_person_and_their_group(
    users: MemoryUsers,
) -> None:
    sessions, attempts = MemorySessions(), MemoryAttempts()

    token = await sign_in(users, sessions, attempts, email="  Demo@Example.org ")

    user = await signed_in_user(users, sessions, token)
    assert (user.display_name, user.group_slug) == ("Demo professor", "vsr-demo")
    assert user.public().model_dump() == {
        "email": "demo@example.org",
        "display_name": "Demo professor",
        "group_name": "Demo research group",
    }
    assert sessions.lifetimes == [HOUR]
    assert token not in sessions.stored_keys()  # only a hash of the cookie is kept


async def test_a_wrong_password_and_an_unknown_email_get_the_same_answer(
    users: MemoryUsers, monkeypatch: pytest.MonkeyPatch
) -> None:
    sessions, attempts = MemorySessions(), MemoryAttempts()
    checks: list[str] = []
    real_check = passwords.verify_password

    def counting_check(stored_hash: str, password: str) -> bool:
        checks.append(password)
        return real_check(stored_hash, password)

    monkeypatch.setattr(auth, "verify_password", counting_check)

    with pytest.raises(AuthError) as wrong:
        await sign_in(users, sessions, attempts, password="guess")
    with pytest.raises(AuthError) as unknown:
        await sign_in(users, sessions, attempts, email="nobody@example.org")

    assert wrong.value.message == unknown.value.message == "This e-mail and password do not match."
    assert wrong.value.status == unknown.value.status == 401
    assert len(checks) == 2  # the unknown e-mail is checked too, so timing gives nothing away
    assert sessions.lifetimes == []


async def test_too_many_wrong_passwords_lock_that_email_even_for_the_right_one(
    users: MemoryUsers,
) -> None:
    sessions, attempts = MemorySessions(), MemoryAttempts()
    for _ in range(MAX_FAILURES_PER_EMAIL):
        with pytest.raises(AuthError):
            await sign_in(users, sessions, attempts, password="guess")

    with pytest.raises(AuthError) as locked:
        await sign_in(users, sessions, attempts, address="198.51.100.7")

    assert locked.value.status == 429
    assert (
        locked.value.message == "Too many sign-in attempts. Please wait 15 minutes and try again."
    )
    assert attempts.lifetimes == {15 * 60}


async def test_a_success_clears_the_earlier_wrong_guesses(users: MemoryUsers) -> None:
    sessions, attempts = MemorySessions(), MemoryAttempts()
    for _ in range(MAX_FAILURES_PER_EMAIL - 1):
        with pytest.raises(AuthError):
            await sign_in(users, sessions, attempts, password="guess")

    await sign_in(users, sessions, attempts)
    with pytest.raises(AuthError) as wrong:
        await sign_in(users, sessions, attempts, password="guess")

    assert wrong.value.status == 401  # counting started again


async def test_one_address_trying_many_emails_is_locked(users: MemoryUsers) -> None:
    sessions, attempts = MemorySessions(), MemoryAttempts()
    for n in range(MAX_FAILURES_PER_ADDRESS):
        with pytest.raises(AuthError):
            await sign_in(users, sessions, attempts, email=f"p{n}@example.org")

    with pytest.raises(AuthError) as locked:
        await sign_in(users, sessions, attempts)
    assert locked.value.status == 429
    await sign_in(users, sessions, attempts, address="198.51.100.7")  # another address still works


async def test_an_account_outside_every_group_cannot_sign_in(users: MemoryUsers) -> None:
    sessions, attempts = MemorySessions(), MemoryAttempts()

    with pytest.raises(AuthError) as refused:
        await sign_in(users, sessions, attempts, email="guest@example.org")

    assert refused.value.status == 403
    assert refused.value.message == (
        "This account is not in a research group yet. Please ask the group's owner."
    )
    assert sessions.lifetimes == []


@pytest.mark.parametrize("token", [None, "", "not-a-session"])
async def test_without_a_valid_session_kyudo_asks_to_sign_in(
    users: MemoryUsers, token: str | None
) -> None:
    with pytest.raises(AuthError) as refused:
        await signed_in_user(users, MemorySessions(), token)

    assert (refused.value.status, refused.value.message) == (401, "Please sign in to use Kyudo.")


async def test_a_removed_account_loses_its_session(users: MemoryUsers) -> None:
    sessions, attempts = MemorySessions(), MemoryAttempts()
    token = await sign_in(users, sessions, attempts)

    users.remove("demo@example.org")

    with pytest.raises(AuthError):
        await signed_in_user(users, sessions, token)


async def test_signing_out_ends_the_session(users: MemoryUsers) -> None:
    sessions, attempts = MemorySessions(), MemoryAttempts()
    token = await sign_in(users, sessions, attempts)

    await log_out(sessions, token)
    await log_out(sessions, token)  # twice is fine
    await log_out(sessions, None)

    with pytest.raises(AuthError):
        await signed_in_user(users, sessions, token)
