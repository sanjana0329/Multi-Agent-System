"""Health endpoints: liveness for the deploy smoke test, readiness for the stores."""

import pytest
from fastapi.testclient import TestClient

from kyudo_api.config import Settings, get_settings
from kyudo_api.main import create_app


async def ok() -> None:
    return None


async def down() -> None:
    raise ConnectionError("refused")


def client_with(checks: dict[str, object]) -> TestClient:
    app = create_app(start_stores=False)
    app.state.ready_checks = checks
    return TestClient(app)


def test_health_is_200_while_the_process_runs() -> None:
    response = client_with({}).get("/api/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_health_names_the_commit_the_image_was_built_from() -> None:
    app = create_app(start_stores=False)
    stamped = Settings(_env_file=None, kyudo_commit="be3ea76")
    app.dependency_overrides[get_settings] = lambda: stamped
    assert TestClient(app).get("/api/health").json()["commit"] == "be3ea76"


def test_health_says_local_when_no_commit_was_stamped(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("KYUDO_COMMIT", raising=False)
    app = create_app(start_stores=False)
    app.dependency_overrides[get_settings] = lambda: Settings(_env_file=None)
    assert TestClient(app).get("/api/health").json()["commit"] == "local"


def test_ready_is_200_when_every_store_answers() -> None:
    response = client_with({"postgres": ok, "redis": ok, "fuseki": ok}).get("/api/health/ready")
    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "checks": {"postgres": "ok", "redis": "ok", "fuseki": "ok"},
    }


def test_ready_is_503_and_names_the_failing_store() -> None:
    response = client_with({"postgres": ok, "redis": down}).get("/api/health/ready")
    assert response.status_code == 503
    assert response.json()["checks"] == {"postgres": "ok", "redis": "unavailable"}


def test_api_docs_live_under_api() -> None:
    assert client_with({}).get("/api/openapi.json").status_code == 200
