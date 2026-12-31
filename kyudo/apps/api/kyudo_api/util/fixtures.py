"""Read the fictional demo data in kyudo/data/fixtures by its relative path."""

import json
from pathlib import Path
from typing import Any

import yaml

from kyudo_api.config import get_settings


def load_fixture(relative_path: str, *, fixtures_dir: Path | None = None) -> Any:
    """Parse a fixture: .json and .yaml become Python data, any other file comes back as text."""
    root = (fixtures_dir or get_settings().fixtures_dir).resolve()
    path = (root / relative_path).resolve()
    if not path.is_relative_to(root):
        raise ValueError(f"{relative_path} points outside the fixtures folder.")
    if not path.is_file():
        raise FileNotFoundError(f"No fixture {relative_path} in {root}.")
    text = path.read_text(encoding="utf-8")
    if path.suffix == ".json":
        return json.loads(text)
    if path.suffix in {".yaml", ".yml"}:
        return yaml.safe_load(text)
    return text
