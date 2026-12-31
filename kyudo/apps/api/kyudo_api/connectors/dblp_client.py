# Owner: M03 Sanjana · Phase 2
"""DBLP client: publications and venues.

Turns DBLP's JSON search answers into paper Findings (for Research) and VenueHits (for Paper
Journey), each with its https://dblp.org/ link. The network (`get`) and the rate limiter (`wait`)
are injected; `wait()` always comes first. Names are shown as people read them: HTML codes
decoded, accents kept, DBLP's '0001' numbers removed.
"""

import html
import json
import logging
import re
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any
from urllib.parse import urlencode

from kyudo_api.connectors.arxiv_client import _author_line, _clean
from kyudo_api.contracts import Finding
from kyudo_api.util.fixtures import load_fixture

logger = logging.getLogger(__name__)

DBLP_URL = "https://dblp.org/"
PUBLICATION_SEARCH_URL = "https://dblp.org/search/publ/api"
VENUE_SEARCH_URL = "https://dblp.org/search/venue/api"
PUBLICATION_FIXTURE = "dblp/publ_provenance.json"
VENUE_FIXTURE = "dblp/venue_search.json"
MAX_RESULTS_PER_REQUEST = 1000  # DBLP search API limit for h
PAPER_CONFIDENCE = 1.0  # the record is read straight from DBLP; relevance is ranked later
_DISAMBIGUATION = re.compile(r" \d{4}$")  # DBLP tells same-named people apart: "... 0001"


class DblpError(RuntimeError):
    """DBLP answered, but not with search results (an error status or unreadable text)."""


@dataclass(frozen=True)
class VenueHit:
    """One venue from a DBLP venue search."""

    name: str
    acronym: str | None
    dblp_url: str
    type: str


def _utc_now() -> datetime:
    """The current moment in UTC (the one clock of this module; tests replace it)."""
    return datetime.now(UTC)


def parse_publications(json_text: str, retrieved_at: datetime) -> list[Finding]:
    """Turn a DBLP publication search response into paper Findings."""
    infos = _hit_infos(json_text)
    papers = []
    for position, info in enumerate(infos, start=1):
        paper = _hit_to_finding(info, retrieved_at)
        if paper is None:
            logger.warning(
                "Left out DBLP hit %d of %d: no title, key or DBLP link.", position, len(infos)
            )
        else:
            papers.append(paper)
    return papers


def parse_venues(json_text: str) -> list[VenueHit]:
    """Turn a DBLP venue search response into VenueHits."""
    infos = _hit_infos(json_text)
    venues = []
    for position, info in enumerate(infos, start=1):
        name = _text(str(info.get("venue") or ""))
        dblp_url = _dblp_link(info.get("url"))
        if not (name and dblp_url):
            logger.warning(
                "Left out DBLP venue %d of %d: no name or DBLP link.", position, len(infos)
            )
            continue
        acronym = _text(str(info.get("acronym") or "")) or None
        venues.append(VenueHit(name, acronym, dblp_url, _text(str(info.get("type") or ""))))
    return venues


def fixture_get(url: str) -> str:
    """Stand-in for `get` in fixture mode: the recorded DBLP answer for that kind of search."""
    fixture = VENUE_FIXTURE if url.startswith(VENUE_SEARCH_URL) else PUBLICATION_FIXTURE
    return json.dumps(load_fixture(fixture), ensure_ascii=False)


class DblpClient:
    """Searches DBLP through an injected `get` and rate-limit `wait`."""

    def __init__(self, get: Callable[[str], str], wait: Callable[[], None] = lambda: None) -> None:
        """Keep the injected HTTP getter and rate-limit wait."""
        self._get = get
        self._wait = wait

    def search_publications(self, query: str, max_results: int = 20) -> list[Finding]:
        """Return publications for the query."""
        if not 1 <= max_results <= MAX_RESULTS_PER_REQUEST:
            raise ValueError(
                f"max_results must be between 1 and {MAX_RESULTS_PER_REQUEST}, got {max_results}."
            )
        answer = self._request(PUBLICATION_SEARCH_URL, {"q": query, "h": max_results})
        return parse_publications(answer, retrieved_at=_utc_now())

    def search_venues(self, query: str) -> list[VenueHit]:
        """Return venues for the query."""
        return parse_venues(self._request(VENUE_SEARCH_URL, {"q": query}))

    def _request(self, search_url: str, params: dict[str, str | int]) -> str:
        """One DBLP request as JSON; always wait() first (rate limit)."""
        search_text = _clean(str(params["q"]))
        if not search_text:
            raise ValueError("A DBLP search needs a search text.")
        url = f"{search_url}?{urlencode({**params, 'q': search_text, 'format': 'json'})}"
        self._wait()
        return self._get(url)


def _hit_infos(json_text: str) -> list[dict[str, Any]]:
    """The 'info' part of every hit in a DBLP search answer (publications or venues)."""
    try:
        result = json.loads(json_text)["result"]
        code = str(result["status"]["@code"])
        status_text = str(result["status"].get("text", ""))
    except (ValueError, KeyError, TypeError, AttributeError) as error:
        raise DblpError("DBLP sent something that is not a readable DBLP answer.") from error
    if code != "200":
        raise DblpError(f"DBLP refused the search: {code} {status_text}".strip())
    hits = (result.get("hits") or {}).get("hit")
    return [hit["info"] for hit in _as_list(hits) if isinstance(hit, dict) and "info" in hit]


def _hit_to_finding(info: dict[str, Any], retrieved_at: datetime) -> Finding | None:
    """One DBLP publication hit as a paper Finding; None without title, key or DBLP link."""
    title = _title(str(info.get("title") or ""))
    key = info.get("key")
    source_url = _dblp_link(info.get("url"))
    if not (title and key and source_url):
        return None
    dblp_authors = [
        {"name": str(author.get("text", "")), "pid": author.get("@pid")}
        for author in _as_list((info.get("authors") or {}).get("author"))
        if isinstance(author, dict)
    ]
    authors = [_person(author["name"]) for author in dblp_authors if author["name"]]
    venue = _venue_line(info)
    return Finding(
        id="dblp-" + str(key).replace("/", "-"),
        kind="paper",
        title=title,
        summary=" · ".join(part for part in (_author_line(authors), venue) if part),
        labels=[_text(str(info["type"]))] if info.get("type") else [],
        source_url=source_url,
        source_label=" · ".join(part for part in ("DBLP", venue) if part),
        agent="research",
        retrieved_at=retrieved_at,
        confidence=PAPER_CONFIDENCE,
        raw={"key": key, "doi_url": info.get("ee"), "authors": dblp_authors},
    )


def _venue_line(info: dict[str, Any]) -> str:
    """'GRAPH 2020': venue and year, whichever DBLP has."""
    venue = ", ".join(_text(str(name)) for name in _as_list(info.get("venue")))
    return " ".join(part for part in (venue, str(info.get("year") or "")) if part)


def _title(dblp_title: str) -> str:
    """DBLP ends every title with '.'; drop that one, keep '?', '!' and '...'."""
    title = _text(dblp_title)
    return title[:-1] if title.endswith(".") and not title.endswith("..") else title


def _person(dblp_name: str) -> str:
    """A name for display: 'Michael Martin 0001' -> 'Michael Martin' (accents kept)."""
    return _DISAMBIGUATION.sub("", _text(dblp_name))


def _text(value: str) -> str:
    """DBLP text for people: HTML codes like '&amp;' decoded, whitespace tidied."""
    return _clean(html.unescape(value))


def _dblp_link(url: object) -> str | None:
    """The link if it points to dblp.org over https, else None (no source, no statement)."""
    return url if isinstance(url, str) and url.startswith(DBLP_URL) else None


def _as_list(value: Any) -> list[Any]:
    """DBLP sends one item as an object and several as a list; always give a list."""
    if value is None:
        return []
    return value if isinstance(value, list) else [value]
