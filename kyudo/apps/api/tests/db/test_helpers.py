"""Small database helpers: password hashing and the LangGraph connection string."""

from kyudo_api.db.checkpoint import psycopg_url
from kyudo_api.services.passwords import hash_password, verify_password


def test_password_hash_verifies_only_the_right_password() -> None:
    stored = hash_password("correct horse battery staple")
    assert stored.startswith("$argon2id$")
    assert verify_password(stored, "correct horse battery staple")
    assert not verify_password(stored, "wrong password")


def test_broken_hash_never_verifies() -> None:
    assert not verify_password("not-a-hash", "anything")


def test_langgraph_gets_a_plain_postgres_url() -> None:
    url = "postgresql+asyncpg://kyudo:pw@postgres:5432/kyudo"
    assert psycopg_url(url) == "postgresql://kyudo:pw@postgres:5432/kyudo"
