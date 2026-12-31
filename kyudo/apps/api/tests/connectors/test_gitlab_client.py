"""GitLab normaliser: raw GitLab API issues and merge requests become sourced Findings."""

from datetime import date
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest

from kyudo_api.connectors.gitlab_client import (
    GitLabSource,
    load_fixture,
    normalise_issue,
    normalise_merge_request,
)
from kyudo_api.util.fixtures import load_fixture as read_fixture

PROJECT_URL = "https://gitlab.example.org/vsr-demo/kyudo-demo"


def _fixture_item(relative_path: str, iid: int) -> dict[str, Any]:
    """One issue or merge request from the demo fixtures, found by its GitLab number."""
    items: list[dict[str, Any]] = read_fixture(relative_path)
    return next(item for item in items if item["iid"] == iid)


def test_issue_with_due_date_labels_and_two_assignees() -> None:
    raw = _fixture_item("gitlab/issues.json", 14)

    finding = normalise_issue(raw, PROJECT_URL)

    assert finding.id == "gitlab-issue-14"
    assert finding.kind == "issue"
    assert finding.title == "#14 Fix SSE reconnect"
    assert finding.due == date(2026, 12, 18)
    assert finding.labels == ["backend", "bug"]
    assert (
        finding.summary == "Open issue, assigned to Jonas Becker and Lena Schmidt, due Fri 18 Dec."
    )
    assert finding.source_url == "https://gitlab.example.org/vsr-demo/kyudo-demo/-/issues/14"
    assert finding.source_label == "GitLab #14"
    assert finding.agent == "project"
    assert finding.confidence == 1.0
    assert finding.raw == raw


def test_issue_without_due_date_or_assignee() -> None:
    raw = _fixture_item("gitlab/issues.json", 19)

    finding = normalise_issue(raw, PROJECT_URL)

    assert finding.title == "#19 Collect feedback on the demo poster"
    assert finding.due is None
    assert finding.summary == "Open issue, nobody assigned yet, no due date."


def test_load_fixture_skips_closed_issue() -> None:
    findings = load_fixture(Path("gitlab/issues.json"))

    assert [finding.title for finding in findings] == [
        "#14 Fix SSE reconnect",
        "#17 Add provenance badge",
        "#9 Document the SPARQL endpoint setup",
        "#19 Collect feedback on the demo poster",
        "#21 Room note for Thursday",
    ]


def test_merge_request_in_draft_state() -> None:
    raw = _fixture_item("gitlab/merge_requests.json", 23)

    finding = normalise_merge_request(raw, PROJECT_URL)

    assert finding.id == "gitlab-mr-23"
    assert finding.kind == "merge_request"
    assert finding.title == "!23 Stream run events over SSE"
    assert finding.summary == "Draft merge request, assigned to Jonas Becker."
    assert finding.labels == ["backend"]
    assert finding.source_url == (
        "https://gitlab.example.org/vsr-demo/kyudo-demo/-/merge_requests/23"
    )
    assert finding.source_label == "GitLab !23"
    assert finding.agent == "project"


def test_draft_title_without_draft_flag_is_still_a_draft() -> None:
    raw = {"iid": 25, "title": "Draft: Export the graph", "state": "opened"}

    finding = normalise_merge_request(raw, PROJECT_URL)

    assert finding.title == "!25 Export the graph"
    assert finding.summary == "Draft merge request, nobody assigned yet."


def test_issue_keeps_a_draft_looking_title() -> None:
    raw = {"iid": 26, "title": "WIP: think about caching", "state": "opened"}

    assert normalise_issue(raw, PROJECT_URL).title == "#26 WIP: think about caching"


def test_load_fixture_reads_open_merge_requests_and_skips_merged() -> None:
    findings = load_fixture(Path("gitlab/merge_requests.json"))

    assert [(finding.kind, finding.title) for finding in findings] == [
        ("merge_request", "!23 Stream run events over SSE"),
        ("merge_request", "!24 Add provenance badge component"),
    ]
    assert findings[1].summary == "Merge request ready for review, assigned to Lena Schmidt."


def test_every_finding_has_https_source_and_timezone_aware_retrieved_at() -> None:
    findings = load_fixture(Path("gitlab/issues.json")) + load_fixture(
        Path("gitlab/merge_requests.json")
    )

    assert len(findings) == 7
    by_id = {finding.id: finding for finding in findings}
    assert by_id["gitlab-issue-14"].source_url == (
        "https://gitlab.example.org/vsr-demo/kyudo-demo/-/issues/14"
    )
    for finding in findings:
        assert finding.source_url.startswith("https://")
        assert finding.retrieved_at.utcoffset() is not None


def test_missing_web_url_links_to_the_item_inside_the_project() -> None:
    raw = {"iid": 30, "title": "Write the demo script", "state": "opened"}

    issue = normalise_issue(raw, PROJECT_URL)
    merge_request = normalise_merge_request(raw, PROJECT_URL + "/")

    assert issue.source_url == f"{PROJECT_URL}/-/issues/30"
    assert merge_request.source_url == f"{PROJECT_URL}/-/merge_requests/30"
    assert issue.labels == []
    assert issue.summary == "Open issue, nobody assigned yet, no due date."


def test_missing_title_and_assignee_name_get_clear_defaults() -> None:
    raw = {"iid": 31, "title": None, "assignees": [{"username": "ksenghani"}], "due_date": "soon"}

    finding = normalise_issue(raw, PROJECT_URL)

    assert finding.title == "#31 (no title)"
    assert finding.due is None
    assert finding.summary == "Open issue, assigned to ksenghani, no due date."


class _FakeItem:
    """Like a python-gitlab issue or merge request object: data comes out of asdict()."""

    def __init__(self, data: dict[str, Any]) -> None:
        self._data = data

    def asdict(self) -> dict[str, Any]:
        return self._data


class _FakeManager:
    """Like project.issues / project.mergerequests: remembers how list() was called."""

    def __init__(self, items: list[dict[str, Any]]) -> None:
        self._items = items
        self.list_calls: list[dict[str, Any]] = []

    def list(self, **options: Any) -> list[_FakeItem]:
        self.list_calls.append(options)
        return [_FakeItem(item) for item in self._items]


def test_fetch_open_reads_open_issues_and_merge_requests_from_the_project() -> None:
    issues = _FakeManager(read_fixture("gitlab/issues.json"))
    merge_requests = _FakeManager(read_fixture("gitlab/merge_requests.json"))
    project = SimpleNamespace(web_url=PROJECT_URL, issues=issues, mergerequests=merge_requests)

    findings = GitLabSource().fetch_open(project)

    assert [finding.source_label for finding in findings] == [
        "GitLab #14",
        "GitLab #17",
        "GitLab #9",
        "GitLab #19",
        "GitLab #21",
        "GitLab !23",
        "GitLab !24",
    ]
    assert issues.list_calls == [{"state": "opened", "get_all": True}]
    assert merge_requests.list_calls == [{"state": "opened", "get_all": True}]


def test_item_without_number_gives_a_clear_error() -> None:
    with pytest.raises(ValueError, match="has no iid"):
        normalise_issue({"title": "Orphan", "state": "opened"}, PROJECT_URL)


def test_item_without_any_https_link_gives_a_clear_error() -> None:
    with pytest.raises(ValueError, match="no https link"):
        normalise_issue({"iid": 5, "title": "Lost", "state": "opened"}, "")


def test_broken_assignee_entry_is_ignored() -> None:
    raw = {"iid": 32, "title": "Tidy", "assignees": [None, {"name": "Lena Schmidt"}]}

    assert normalise_issue(raw, PROJECT_URL).summary == (
        "Open issue, assigned to Lena Schmidt, no due date."
    )


def test_one_broken_item_does_not_stop_the_others() -> None:
    broken = {"title": "Orphan", "state": "opened"}
    issues = _FakeManager([broken, _fixture_item("gitlab/issues.json", 14)])
    project = SimpleNamespace(web_url=PROJECT_URL, issues=issues, mergerequests=_FakeManager([]))

    findings = GitLabSource().fetch_open(project)

    assert [finding.title for finding in findings] == ["#14 Fix SSE reconnect"]
