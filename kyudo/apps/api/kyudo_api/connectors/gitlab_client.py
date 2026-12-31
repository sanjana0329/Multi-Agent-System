# Owner: M02 Dhaval · Phase 1
"""GitLab issue and merge-request normaliser: raw GitLab API data to sourced Findings."""

import logging
import re
from collections.abc import Callable, Iterable
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any, Literal

from kyudo_api.contracts import Finding
from kyudo_api.util.fixtures import load_fixture as read_fixture
from kyudo_api.util.format import format_day

logger = logging.getLogger(__name__)

GitLabKind = Literal["issue", "merge_request"]

_SIGN: dict[GitLabKind, str] = {"issue": "#", "merge_request": "!"}
_ID_PREFIX: dict[GitLabKind, str] = {"issue": "gitlab-issue", "merge_request": "gitlab-mr"}
_PATH_SEGMENT: dict[GitLabKind, str] = {"issue": "issues", "merge_request": "merge_requests"}
_DRAFT_PREFIX = re.compile(r"^\s*(draft:|\[draft\]|\(draft\)|wip:)\s*", re.IGNORECASE)


def normalise_issue(raw: dict[str, Any], project_url: str) -> Finding:
    """Turn one GitLab API issue into a Finding (kind 'issue')."""
    due = _parse_due(raw.get("due_date"))
    summary = f"Open issue, {_assigned_text(raw)}, {_due_text(due)}."
    title = _title_text(_raw_title(raw))
    return _finding(raw, project_url, kind="issue", title=title, summary=summary, due=due)


def normalise_merge_request(raw: dict[str, Any], project_url: str) -> Finding:
    """Turn one GitLab API merge request into a Finding (kind 'merge_request')."""
    state = "Draft merge request" if _is_draft(raw) else "Merge request ready for review"
    summary = f"{state}, {_assigned_text(raw)}."
    due = _parse_due(raw.get("due_date"))
    # The draft state is in the summary, so the title drops GitLab's "Draft:" prefix.
    title = _title_text(_DRAFT_PREFIX.sub("", _raw_title(raw)))
    return _finding(raw, project_url, kind="merge_request", title=title, summary=summary, due=due)


def load_fixture(path: Path) -> list[Finding]:
    """Read issues.json or merge_requests.json and return Findings for open items.

    `path` counts from kyudo/data/fixtures, e.g. Path("gitlab/issues.json").
    """
    items: list[dict[str, Any]] = read_fixture(path.as_posix())
    return _open_findings(items, lambda raw: _normalise_any(raw, _project_url_of(raw)))


class GitLabSource:
    """Reads open issues and merge requests from an injected python-gitlab project."""

    def fetch_open(self, project: Any) -> list[Finding]:
        """Return Findings for the project's open issues and merge requests."""
        project_url = str(project.web_url)
        issues = _as_dicts(project.issues.list(state="opened", get_all=True))
        merge_requests = _as_dicts(project.mergerequests.list(state="opened", get_all=True))
        return _open_findings(
            issues, lambda raw: normalise_issue(raw, project_url)
        ) + _open_findings(merge_requests, lambda raw: normalise_merge_request(raw, project_url))


def _finding(
    raw: dict[str, Any],
    project_url: str,
    *,
    kind: GitLabKind,
    title: str,
    summary: str,
    due: date | None,
) -> Finding:
    """The fields issues and merge requests share, e.g. title '#14 Fix SSE reconnect'."""
    number = _number(raw)
    reference = f"{_SIGN[kind]}{number}"
    return Finding(
        id=f"{_ID_PREFIX[kind]}-{number}",
        kind=kind,
        title=f"{reference} {title}",
        summary=summary,
        due=due,
        labels=[label for label in raw.get("labels") or [] if isinstance(label, str)],
        source_url=_source_url(raw, project_url, kind, number),
        source_label=f"GitLab {reference}",
        agent="project",
        retrieved_at=datetime.now(UTC),
        confidence=1.0,
        raw=raw,
    )


def _raw_title(raw: dict[str, Any]) -> str:
    """The title exactly as GitLab sent it, or '' when it is missing."""
    return str(raw.get("title") or "")


def _title_text(title: str) -> str:
    """The title without stray spaces, or '(no title)' when GitLab sent none."""
    return title.strip() or "(no title)"


def _is_draft(raw: dict[str, Any]) -> bool:
    """A merge request is a draft if GitLab flags it or its title starts with 'Draft:'/'WIP:'."""
    title = _raw_title(raw)
    return bool(raw.get("draft") or raw.get("work_in_progress") or _DRAFT_PREFIX.match(title))


def _number(raw: dict[str, Any]) -> int:
    """GitLab's number inside the project (iid, the 14 in '#14'); without it there is no source."""
    iid = raw.get("iid")
    if isinstance(iid, int) and not isinstance(iid, bool) and iid > 0:
        return iid
    if isinstance(iid, str) and iid.isdigit():
        return int(iid)
    raise ValueError(f"GitLab item (id {raw.get('id')}) has no iid, so it has no page to link.")


def _source_url(raw: dict[str, Any], project_url: str, kind: GitLabKind, number: int) -> str:
    """GitLab's own web URL, or the item's page built from the project URL when it is missing."""
    web_url = raw.get("web_url")
    if isinstance(web_url, str) and web_url.startswith("https://"):
        return web_url
    built_url = f"{project_url.rstrip('/')}/-/{_PATH_SEGMENT[kind]}/{number}"
    if not built_url.startswith("https://"):
        # No source, no statement: an item we cannot link never becomes a Finding.
        raise ValueError(f"GitLab item {_SIGN[kind]}{number} has no https link.")
    return built_url


def _open_findings(
    items: Iterable[dict[str, Any]], normalise: Callable[[dict[str, Any]], Finding]
) -> list[Finding]:
    """Findings for the open items; a broken item is logged and skipped, never stops the rest."""
    findings: list[Finding] = []
    for raw in items:
        if not _is_open(raw):
            continue
        try:
            findings.append(normalise(raw))
        except ValueError as error:
            logger.warning("Skipped GitLab item %s: %s", raw.get("id"), type(error).__name__)
    return findings


def _as_dicts(gitlab_objects: Iterable[Any]) -> list[dict[str, Any]]:
    """The raw API dicts behind python-gitlab objects."""
    return [gitlab_object.asdict() for gitlab_object in gitlab_objects]


def _normalise_any(raw: dict[str, Any], project_url: str) -> Finding:
    """Issue or merge request, told apart by branches (only merge requests have them)."""
    if "source_branch" in raw or "target_branch" in raw:
        return normalise_merge_request(raw, project_url)
    return normalise_issue(raw, project_url)


def _is_open(raw: dict[str, Any]) -> bool:
    """Only open items matter; closed, merged and locked ones are skipped."""
    return raw.get("state") == "opened"


def _project_url_of(raw: dict[str, Any]) -> str:
    """The project page an item belongs to: everything before '/-/' in its web URL."""
    return str(raw.get("web_url") or "").split("/-/")[0]


def _parse_due(value: Any) -> date | None:
    """GitLab's 'YYYY-MM-DD' due date, or None when it is missing or unreadable."""
    if not isinstance(value, str):
        return None
    try:
        return date.fromisoformat(value)
    except ValueError:
        return None


def _assigned_text(raw: dict[str, Any]) -> str:
    """'assigned to A and B', or 'nobody assigned yet'."""
    names = [
        name
        for assignee in raw.get("assignees") or []
        if isinstance(assignee, dict) and (name := assignee.get("name") or assignee.get("username"))
    ]
    return f"assigned to {_join_names(names)}" if names else "nobody assigned yet"


def _due_text(due: date | None) -> str:
    """'due Fri 18 Dec', or 'no due date'."""
    return f"due {format_day(due)}" if due else "no due date"


def _join_names(names: list[str]) -> str:
    """Names as people write them: 'A', 'A and B', 'A, B and C'."""
    if len(names) <= 1:
        return "".join(names)
    return f"{', '.join(names[:-1])} and {names[-1]}"
