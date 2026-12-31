"""Approved issues go to the GitLab demo project exactly once."""

from datetime import date
from types import SimpleNamespace
from typing import Any

from pydantic import SecretStr

from kyudo_api.config import Settings
from kyudo_api.contracts import IssueDraft
from kyudo_api.graph.deps import CreatedIssue
from kyudo_api.services.issue_tracker import (
    GitLabIssueTracker,
    LogIssueTracker,
    make_issue_tracker,
)

DEMO = "https://gitlab.example.org/vsr-demo/kyudo-demo/-/issues"
ISSUE = IssueDraft(
    id="i1",
    title="Send the abstract draft to Clara Weber",
    description="Open action item from the meeting on Thu 10 Dec.",
    due=date(2026, 12, 16),
    fact_ids=["minutes-action-2"],
)


class FakeIssues:
    """Stands in for python-gitlab's project.issues: keeps what was created."""

    def __init__(self) -> None:
        self.created: list[dict[str, Any]] = []
        self.searches: list[str] = []

    def list(self, *, search: str, get_all: bool) -> list[SimpleNamespace]:
        self.searches.append(search)
        return [
            self._issue(number, data)
            for number, data in enumerate(self.created, start=31)
            if search in data["description"]
        ]

    def create(self, data: dict[str, Any]) -> SimpleNamespace:
        self.created.append(data)
        return self._issue(30 + len(self.created), data)

    @staticmethod
    def _issue(number: int, data: dict[str, Any]) -> SimpleNamespace:
        return SimpleNamespace(
            iid=number, web_url=f"{DEMO}/{number}", description=data["description"]
        )


async def test_an_approved_issue_is_created_with_its_due_date_and_a_hidden_run_marker() -> None:
    issues = FakeIssues()
    tracker = GitLabIssueTracker(SimpleNamespace(issues=issues))

    created = await tracker.create("run-001", ISSUE)

    assert created == CreatedIssue(31, f"{DEMO}/31")
    assert issues.created == [
        {
            "title": "Send the abstract draft to Clara Weber",
            "description": (
                "Open action item from the meeting on Thu 10 Dec.\n\n"
                "_Created by Kyudo after a person approved it._\n\n"
                "<!-- kyudo:run-001/i1 -->"
            ),
            "due_date": "2026-12-16",
        }
    ]


async def test_asked_again_for_the_same_run_and_issue_it_returns_the_existing_one() -> None:
    issues = FakeIssues()
    tracker = GitLabIssueTracker(SimpleNamespace(issues=issues))

    first = await tracker.create("run-001", ISSUE)
    again = await tracker.create("run-001", ISSUE)
    other_run = await tracker.create("run-002", ISSUE)

    assert again == first
    assert other_run == CreatedIssue(32, f"{DEMO}/32")
    assert len(issues.created) == 2
    assert issues.searches[0] == "kyudo:run-001/i1"


async def test_an_issue_without_a_due_date_is_created_without_one() -> None:
    issues = FakeIssues()
    tracker = GitLabIssueTracker(SimpleNamespace(issues=issues))

    await tracker.create("run-001", ISSUE.model_copy(update={"due": None}))

    assert "due_date" not in issues.created[0]


async def test_without_a_demo_project_the_issue_is_only_logged(caplog: Any) -> None:
    caplog.set_level("INFO", logger="kyudo.issues")

    assert await LogIssueTracker().create("run-001", ISSUE) is None
    assert "issue_ready i1 facts=1" in caplog.text
    assert "Clara" not in caplog.text  # titles can name people; the log never does


def test_the_real_tracker_is_used_only_with_both_demo_settings() -> None:
    none = Settings(_env_file=None)
    only_id = Settings(_env_file=None, gitlab_demo_project_id="4242")
    both = Settings(
        _env_file=None, gitlab_demo_project_id="4242", gitlab_demo_token=SecretStr("glpat-test")
    )

    assert isinstance(make_issue_tracker(none), LogIssueTracker)
    assert isinstance(make_issue_tracker(only_id), LogIssueTracker)
    assert isinstance(make_issue_tracker(both), GitLabIssueTracker)  # built lazily: no network
