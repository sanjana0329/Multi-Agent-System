"""Shared test setup: integration tests run only with KYUDO_INTEGRATION=1 (needs Docker)."""

import os

import pytest


def pytest_collection_modifyitems(config: pytest.Config, items: list[pytest.Item]) -> None:
    """Skip tests marked `integration` unless KYUDO_INTEGRATION=1."""
    if os.environ.get("KYUDO_INTEGRATION") == "1":
        return
    skip = pytest.mark.skip(reason="needs Postgres/Redis/Fuseki: set KYUDO_INTEGRATION=1")
    for item in items:
        if "integration" in item.keywords:
            item.add_marker(skip)
