"""Sign-in over HTTP as the web app uses it, and the lock on every other route."""

import asyncio

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from kyudo_api.config import Settings, get_settings
from kyudo_api.main import create_app
from tests.services.fakes import (
    DEMO_LOGIN,
    MemoryEventStream,
    MemoryQueue,
    MemoryRunStore,
    with_memory_accounts,
)

SIGN_IN = "Please sign in to use Kyudo."


def make_app(store: MemoryRunStore | None = None) -> FastAPI:
    app = create_app(start_stores=False)
    app.state.run_store = store or MemoryRunStore()
    app.state.job_queue, app.state.event_stream = MemoryQueue(), MemoryEventStream()
    with_memory_accounts(app)
    return app


def test_signing_in_sets_a_cookie_scripts_cannot_read_and_says_who_is_in() -> None:
    client = TestClient(make_app())

    response = client.post("/api/auth/login", json=DEMO_LOGIN)

    assert response.status_code == 200
    assert response.json() == {
        "email": "demo@example.org",
        "display_name": "Demo professor",
        "group_name": "Demo research group",
    }
    cookie = response.headers["set-cookie"]
    assert cookie.startswith("kyudo_session=")
    for flag in ("HttpOnly", "SameSite=lax", "Path=/", "Max-Age=43200"):
        assert flag in cookie
    assert "Secure" not in cookie  # local and test run on plain http
    assert client.get("/api/auth/me").json()["display_name"] == "Demo professor"


def test_on_production_the_cookie_only_travels_over_https() -> None:
    app = make_app()
    app.dependency_overrides[get_settings] = lambda: Settings(_env_file=None, app_env="production")

    response = TestClient(app).post("/api/auth/login", json=DEMO_LOGIN)

    assert "Secure" in response.headers["set-cookie"]


def test_a_wrong_password_sets_no_cookie_and_says_so_plainly() -> None:
    client = TestClient(make_app())

    response = client.post("/api/auth/login", json={**DEMO_LOGIN, "password": "guess"})

    assert response.status_code == 401
    assert response.json() == {"detail": "This e-mail and password do not match."}
    assert "set-cookie" not in response.headers


def test_after_five_wrong_passwords_the_account_waits() -> None:
    client = TestClient(make_app())
    for _ in range(5):
        client.post("/api/auth/login", json={**DEMO_LOGIN, "password": "guess"})

    response = client.post("/api/auth/login", json=DEMO_LOGIN)

    assert response.status_code == 429


def test_signing_out_ends_the_session_and_removes_the_cookie() -> None:
    client = TestClient(make_app())
    client.post("/api/auth/login", json=DEMO_LOGIN)
    old_cookie = client.cookies["kyudo_session"]

    response = client.post("/api/auth/logout")

    assert response.status_code == 204
    assert 'kyudo_session=""' in response.headers["set-cookie"]
    assert client.get("/api/auth/me").json() == {"detail": SIGN_IN}
    client.cookies.set("kyudo_session", old_cookie)  # a copied cookie is dead on the server too
    assert client.get("/api/auth/me").status_code == 401


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("GET", "/api/auth/me"),
        ("POST", "/api/runs"),
        ("GET", "/api/runs"),
        ("GET", "/api/runs/run-000000000001"),
        ("GET", "/api/runs/run-000000000001/draft"),
        ("POST", "/api/runs/run-000000000001/decisions"),
        ("GET", "/api/runs/run-000000000001/events"),
    ],
)
def test_without_signing_in_every_route_asks_to_sign_in(method: str, path: str) -> None:
    client = TestClient(make_app())

    response = client.request(method, path, json={"goal": "x", "decisions": []})

    assert (response.status_code, response.json()) == (401, {"detail": SIGN_IN})


def test_health_and_the_audience_qr_page_stay_open() -> None:
    client = TestClient(make_app())

    assert client.get("/api/health").status_code == 200
    assert client.post("/api/qr/items", json={"text": "What about provenance?"}).status_code == 200


def test_runs_of_another_group_stay_invisible() -> None:
    store = MemoryRunStore(groups=("vsr-demo", "other-group"))
    other = asyncio.run(store.create("Plan the other group's retreat", "other-group"))
    client = TestClient(make_app(store))
    client.post("/api/auth/login", json=DEMO_LOGIN)

    assert client.get("/api/runs").json() == []
    assert client.get(f"/api/runs/{other.id}").status_code == 404
    assert client.get(f"/api/runs/{other.id}/events").status_code == 404
