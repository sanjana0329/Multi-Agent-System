"""Creating approved issues in the GitLab demo project, never twice.

Each issue carries a hidden marker (`<!-- kyudo:<run>/<item> -->`). Before creating, the
tracker searches for that marker, so a retried send step finds the issue it already made.
The token is separate from the read-only connector token and limited to one demo project.
"""

import asyncio
import logging
from typing import Any

import gitlab

from kyudo_api.config import Settings
from kyudo_api.contracts import IssueDraft
from kyudo_api.graph.deps import CreatedIssue, IssueTracker

log = logging.getLogger("kyudo.issues")

FOOTER = "_Created by Kyudo after a person approved it._"
TIMEOUT_SECONDS = 20


class LogIssueTracker:
    """No demo project set up: log that the issue is ready, create nothing."""

    async def create(self, run_id: str, issue: IssueDraft) -> CreatedIssue | None:
        """Log ids and counts only (titles can name people); there is no GitLab issue."""
        log.info("issue_ready %s facts=%d", issue.id, len(issue.fact_ids))
        return None


class GitLabIssueTracker:
    """Creates issues through an injected python-gitlab project."""

    def __init__(self, project: Any) -> None:
        """`project` is a python-gitlab project (or a fake with `.issues`)."""
        self._project = project

    async def create(self, run_id: str, issue: IssueDraft) -> CreatedIssue:
        """The issue in GitLab: the existing one for this run and item, or a new one."""
        return await asyncio.to_thread(self._create, run_id, issue)

    def _create(self, run_id: str, issue: IssueDraft) -> CreatedIssue:
        """Search for the marker first, then create (python-gitlab blocks, so in a thread)."""
        marker = _marker(run_id, issue.id)
        for existing in self._project.issues.list(search=marker, get_all=False):
            if marker in (existing.description or ""):
                return CreatedIssue(int(existing.iid), str(existing.web_url))
        data: dict[str, str] = {
            "title": issue.title,
            "description": f"{issue.description}\n\n{FOOTER}\n\n<!-- {marker} -->",
        }
        if issue.due is not None:
            data["due_date"] = issue.due.isoformat()
        created = self._project.issues.create(data)
        log.info("issue_created %s number=%s", issue.id, created.iid)
        return CreatedIssue(int(created.iid), str(created.web_url))


def make_issue_tracker(settings: Settings) -> IssueTracker:
    """The GitLab tracker when the demo project and its token are set, else the logger."""
    project_id = settings.gitlab_demo_project_id.strip()
    token = settings.gitlab_demo_token.get_secret_value()
    if not project_id or not token:
        return LogIssueTracker()
    client = gitlab.Gitlab(settings.gitlab_url, private_token=token, timeout=TIMEOUT_SECONDS)
    return GitLabIssueTracker(client.projects.get(project_id, lazy=True))  # no request yet


def _marker(run_id: str, item_id: str) -> str:
    """The hidden text that ties a GitLab issue to one item of one run."""
    return f"kyudo:{run_id}/{item_id}"
