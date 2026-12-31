# Owner: M03 Sanjana · Phase 3
"""Conference catalogue for Paper Journey.

Loads kyudo/data/conferences.yaml (every value checked against the official call for papers,
`tba` when not published) with strict validation, and ranks venues by how well their topics
fit a researcher's keywords: 1 per exact topic, 0.5 inside a longer topic, averaged.
"""

from datetime import date
from pathlib import Path
from typing import Any, Literal

import yaml
from pydantic import BaseModel, ConfigDict, HttpUrl, ValidationError
from pydantic_core import ErrorDetails

from kyudo_api.connectors.arxiv_client import _clean

EXACT_MATCH = 1.0  # the keyword is one of the conference's topics
PARTIAL_MATCH = 0.5  # the keyword appears inside a longer topic


class ConferenceFileError(ValueError):
    """conferences.yaml has an entry that does not match the Conference model."""


class Conference(BaseModel):
    """One venue from conferences.yaml, every value checked against its CFP page."""

    model_config = ConfigDict(extra="forbid")  # a typo like 'cfp_ulr' is an error, not ignored

    name: str
    acronym: str
    url: HttpUrl
    cfp_url: HttpUrl
    next_deadline: date | Literal["tba"]
    page_limit: int | None
    review_type: str
    core_rank: str
    topics: list[str]
    checked_on: date


def load_conferences(path: Path) -> list[Conference]:
    """Load and validate conferences.yaml."""
    entries = yaml.safe_load(path.read_text(encoding="utf-8"))
    if not isinstance(entries, list) or not entries:
        raise ConferenceFileError(
            f"{path.name} must be a list of conferences (one '- name: ...' each)."
        )
    conferences = [
        _checked_entry(entry, number, path) for number, entry in enumerate(entries, start=1)
    ]
    seen: set[str] = set()
    for conference in conferences:
        if conference.acronym in seen:
            raise ConferenceFileError(
                f"{path.name}: acronym {conference.acronym} appears twice; keep one entry."
            )
        seen.add(conference.acronym)
    return conferences


def _normal(text: str) -> str:
    """Text for comparing: lower case, single spaces (' Web  Engineering' -> 'web engineering')."""
    return _clean(text).casefold()


def _checked_entry(entry: Any, number: int, path: Path) -> Conference:
    """One YAML entry as a Conference, or one clear line naming the entry and its problems."""
    try:
        return Conference.model_validate(entry)
    except ValidationError as error:
        acronym = entry.get("acronym", "?") if isinstance(entry, dict) else "?"
        problems = "; ".join(_problem(detail) for detail in error.errors())
        raise ConferenceFileError(f"{path.name}, entry {number} ({acronym}): {problems}") from error


def _problem(detail: ErrorDetails) -> str:
    """One Pydantic error in plain words: 'cfp_url is missing' or 'url: <what is wrong>'."""
    field = ".".join(str(part) for part in detail["loc"])
    if detail["type"] == "missing":
        return f"{field} is missing"
    return f"{field}: {detail['msg']}"


def filter_by_topic(
    conferences: list[Conference], keywords: list[str]
) -> list[tuple[Conference, float]]:
    """Return conferences matching the keywords with a simple fit score."""
    wanted = [_normal(keyword) for keyword in keywords if _normal(keyword)]
    if not wanted:
        raise ValueError("The topic filter needs at least one keyword.")
    scored = [(conference, _fit(conference, wanted)) for conference in conferences]
    matches = [(conference, score) for conference, score in scored if score > 0]
    return sorted(matches, key=lambda match: (-match[1], match[0].acronym))


def _fit(conference: Conference, keywords: list[str]) -> float:
    """Average over the keywords: 1 for an exact topic, 0.5 inside a longer topic, else 0."""
    topics = [_normal(topic) for topic in conference.topics]
    points = []
    for keyword in keywords:
        if keyword in topics:
            points.append(EXACT_MATCH)
        elif any(keyword in topic for topic in topics):
            points.append(PARTIAL_MATCH)
        else:
            points.append(0.0)
    return sum(points) / len(points)
