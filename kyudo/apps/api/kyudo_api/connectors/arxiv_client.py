# Owner: M03 Sanjana · Phase 1
"""arXiv client: query builder and Atom parser.

Turns a researcher's keywords into an arXiv API search and arXiv's Atom answer into paper
Findings, each with its https://arxiv.org/abs/ link. The network (`get`) and the rate limiter
(`wait`, arXiv allows one request every 3 seconds) are injected; `wait()` always comes first.
"""

import io
import logging
import re
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any
from urllib.parse import urlencode

import feedparser

from kyudo_api.contracts import Finding
from kyudo_api.util.fixtures import load_fixture
from kyudo_api.util.format import berlin_date, format_day

logger = logging.getLogger(__name__)

ARXIV_API_URL = "https://export.arxiv.org/api/query"
ARXIV_ABS_URL = "https://arxiv.org/abs/"
AUTHORS_SHOWN = 3
SAMPLE_FEED_FIXTURE = "arxiv/sample_feed.xml"
MAX_RESULTS_PER_REQUEST = 2000  # arXiv's documented limit per request
PAPER_CONFIDENCE = 1.0  # the paper is read straight from arXiv; relevance is ranked later
_VERSION = re.compile(r"v\d+$")  # "2611.00128v2" -> "2611.00128"


class ArxivError(RuntimeError):
    """arXiv answered, but not with papers (an error message or an unreadable feed)."""


def _utc_now() -> datetime:
    """The current moment in UTC (the one clock of this module; tests replace it)."""
    return datetime.now(UTC)


def build_query(keywords: list[str], days: int) -> str:
    """Return the arXiv API query string (title and abstract, newest first)."""
    if days < 1:
        raise ValueError(f"days must be 1 or more, got {days}.")
    phrases = [_clean(keyword.replace('"', " ")) for keyword in keywords]
    terms = [f'(ti:"{phrase}" OR abs:"{phrase}")' for phrase in phrases if phrase]
    if not terms:
        raise ValueError("An arXiv search needs at least one keyword.")
    now = _utc_now()
    since = now - timedelta(days=days)
    terms.append(f"submittedDate:[{since:%Y%m%d}0000 TO {now:%Y%m%d}2359]")
    return urlencode(
        {
            "search_query": " AND ".join(terms),
            "sortBy": "submittedDate",
            "sortOrder": "descending",
        }
    )


def parse_feed(xml_text: str, retrieved_at: datetime) -> list[Finding]:
    """Turn an arXiv Atom feed into paper Findings."""
    # Bytes, never str: feedparser opens a str that looks like a URL or file path.
    feed = feedparser.parse(io.BytesIO(xml_text.encode("utf-8")))
    if not feed.get("version", "").startswith("atom"):
        raise ArxivError("arXiv sent something that is not a readable arXiv feed.")
    for entry in feed.entries:
        if "/api/errors" in entry.get("id", ""):
            raise ArxivError(f"arXiv refused the search: {_clean(entry.get('summary', ''))}")
    papers = [_entry_to_finding(entry, retrieved_at) for entry in feed.entries]
    return [paper for paper in papers if paper is not None]


def _entry_to_finding(entry: Any, retrieved_at: datetime) -> Finding | None:
    """One Atom <entry> as a paper Finding; None if it has no title or arXiv link."""
    title = _clean(entry.get("title", ""))
    source_url = _https(entry.get("link", ""))
    if not title or not source_url.startswith(ARXIV_ABS_URL):
        logger.warning("Left out arXiv entry %r: no title or no arXiv link.", entry.get("id"))
        return None
    arxiv_id = _VERSION.sub("", source_url.removeprefix(ARXIV_ABS_URL))
    authors = [_clean(author.name) for author in entry.get("authors", [])]
    return Finding(
        id=f"arxiv-{arxiv_id.replace('/', '-')}",  # "cs/0112017" -> "arxiv-cs-0112017"
        kind="paper",
        title=title,
        summary=_author_line(authors),
        labels=[tag.term for tag in entry.get("tags", [])],
        source_url=source_url,
        source_label=f"arXiv {arxiv_id}",
        agent="research",
        retrieved_at=retrieved_at,
        confidence=PAPER_CONFIDENCE,
        reason=_published_line(entry.get("published", "")),
        raw={"arxiv_id": arxiv_id, "published": entry.get("published"), "authors": authors},
    )


def fixture_get(url: str) -> str:
    """Stand-in for `get` in fixture mode: answers every search with the sample feed."""
    del url  # same shape as the real `get(url)`; the sample feed ignores the query
    feed: str = load_fixture(SAMPLE_FEED_FIXTURE)
    return feed


class ArxivClient:
    """Searches arXiv through an injected `get` and rate-limit `wait`."""

    def __init__(self, get: Callable[[str], str], wait: Callable[[], None] = lambda: None) -> None:
        """Keep the injected HTTP getter and rate-limit wait."""
        self._get = get
        self._wait = wait

    def search(self, keywords: list[str], max_results: int = 20, days: int = 30) -> list[Finding]:
        """Return new papers for the keywords; calls wait() before every request."""
        if not 1 <= max_results <= MAX_RESULTS_PER_REQUEST:
            raise ValueError(
                f"max_results must be between 1 and {MAX_RESULTS_PER_REQUEST}, got {max_results}."
            )
        url = f"{ARXIV_API_URL}?{build_query(keywords, days)}&start=0&max_results={max_results}"
        self._wait()
        return parse_feed(self._get(url), retrieved_at=_utc_now())


def _author_line(authors: list[str]) -> str:
    """'A, B, C et al.' for long author lists, all names for short ones."""
    shown = ", ".join(authors[:AUTHORS_SHOWN])
    return f"{shown} et al." if len(authors) > AUTHORS_SHOWN else shown


def _published_line(published: str) -> str | None:
    """'Published Thu 29 Oct' (Berlin day), or None when the feed has no readable date."""
    try:
        day = berlin_date(datetime.fromisoformat(published))
    except ValueError:  # empty, not a date, or without timezone
        return None
    return f"Published {format_day(day)}"


def _clean(text: str) -> str:
    """Collapse line breaks and repeated spaces from the feed; letters stay as they are."""
    return " ".join(text.split())


def _https(url: str) -> str:
    """arXiv still sends some links as http://; Kyudo only shows https links."""
    return "https://" + url.removeprefix("http://") if url.startswith("http://") else url
