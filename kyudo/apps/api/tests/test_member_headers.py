"""Every member file starts with its owner line (and `Status: stub` until it is built)."""

import importlib.util
from pathlib import Path

import pytest

from tests.test_member_signatures import SIGNATURES


def _source(module: str) -> Path:
    spec = importlib.util.find_spec(module)
    assert spec is not None and spec.origin is not None
    return Path(spec.origin)


@pytest.mark.parametrize("module", sorted(SIGNATURES))
def test_member_file_starts_with_its_owner(module: str) -> None:
    first, second, *_ = _source(module).read_text(encoding="utf-8").splitlines()
    assert first.startswith("# Owner: M0"), f"{module}: start with '# Owner: M0X Name · Phase N'"
    if second.startswith("# Status:"):
        assert second == "# Status: stub", f"{module}: drop the Status line once built"
