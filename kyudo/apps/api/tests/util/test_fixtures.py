"""load_fixture reads the fictional demo data by its path inside data/fixtures."""

from pathlib import Path

import pytest

from kyudo_api.util.fixtures import load_fixture


def test_yaml_fixtures_are_parsed() -> None:
    group = load_fixture("group.yaml")
    assert [person["id"] for person in group["people"]][:2] == ["P1", "P2"]


def test_json_fixtures_are_parsed() -> None:
    issues = load_fixture("gitlab/issues.json")
    assert any(issue["iid"] == 14 for issue in issues)


def test_other_fixtures_come_back_as_text() -> None:
    assert load_fixture("calendar/group.ics").startswith("BEGIN:VCALENDAR")


def test_a_missing_fixture_names_the_file() -> None:
    with pytest.raises(FileNotFoundError, match=r"gitlab/nope\.json"):
        load_fixture("gitlab/nope.json")


def test_paths_outside_the_fixtures_folder_are_refused() -> None:
    with pytest.raises(ValueError, match="outside"):
        load_fixture("../../apps/api/pyproject.toml")


def test_another_folder_can_be_passed_in(tmp_path: Path) -> None:
    (tmp_path / "note.md").write_text("# Minutes", encoding="utf-8")
    assert load_fixture("note.md", fixtures_dir=tmp_path) == "# Minutes"
