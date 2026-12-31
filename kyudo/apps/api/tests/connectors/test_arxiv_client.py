"""arXiv client: query builder, Atom parser and the rate-limited search (no network)."""

import socket
import urllib.request
from datetime import UTC, datetime
from urllib.parse import parse_qs, urlsplit

import pytest

from kyudo_api.config import get_settings
from kyudo_api.connectors import arxiv_client
from kyudo_api.connectors.arxiv_client import (
    ArxivClient,
    ArxivError,
    build_query,
    fixture_get,
    parse_feed,
)
from kyudo_api.contracts import Finding
from kyudo_api.util.fixtures import load_fixture

# Fixtures are built around the week of Mon 14 Dec 2026.
NOW = datetime(2026, 12, 16, 9, 30, tzinfo=UTC)
SAMPLE_FEED: str = load_fixture("arxiv/sample_feed.xml")


def sample_papers() -> list[Finding]:
    """The sample feed parsed as if read at NOW."""
    return parse_feed(SAMPLE_FEED, retrieved_at=NOW)


@pytest.fixture(autouse=True)
def fixed_clock(monkeypatch: pytest.MonkeyPatch) -> None:
    """Every test sees the same 'now', so date ranges never depend on today."""
    monkeypatch.setattr(arxiv_client, "_utc_now", lambda: NOW)


@pytest.fixture(autouse=True)
def no_network(monkeypatch: pytest.MonkeyPatch) -> None:
    """Any real connection attempt fails the test: arXiv is only ever reached via `get`."""

    def refuse(*_args: object, **_kwargs: object) -> None:
        raise AssertionError("A test tried to use the real network.")

    monkeypatch.setattr(socket.socket, "connect", refuse)
    monkeypatch.setattr(socket, "create_connection", refuse)


def test_query_for_two_keywords_is_url_safe_and_newest_first() -> None:
    query = build_query(["provenance", "knowledge graph"], days=30)

    assert " " not in query
    assert '"' not in query
    params = parse_qs(query)
    assert params["search_query"] == [
        '(ti:"provenance" OR abs:"provenance")'
        ' AND (ti:"knowledge graph" OR abs:"knowledge graph")'
        " AND submittedDate:[202611160000 TO 202612162359]"
    ]
    assert params["sortBy"] == ["submittedDate"]
    assert params["sortOrder"] == ["descending"]


def test_sample_feed_gives_one_research_paper_per_entry() -> None:
    papers = sample_papers()

    assert len(papers) == 5
    assert {paper.kind for paper in papers} == {"paper"}
    assert {paper.agent for paper in papers} == {"research"}


def test_more_than_three_authors_are_shortened_to_three_and_et_al() -> None:
    papers = {paper.id: paper for paper in sample_papers()}

    four_authors = papers["arxiv-2611.00128"]
    assert four_authors.summary == "Jingcheng Wu, Ratan Bahadur Thapa, Daniel Hernández et al."
    three_authors = papers["arxiv-2611.33174"]
    assert three_authors.summary == "Junhong Huang, Xin Tong, Jun Xia"
    one_author = papers["arxiv-2608.21418"]
    assert one_author.summary == "Grama Chethan"


class RecordingArxiv:
    """Fake arXiv: answers with the sample feed and records every wait() and get(url)."""

    def __init__(self) -> None:
        self.calls: list[str] = []
        self.urls: list[str] = []

    def wait(self) -> None:
        self.calls.append("wait")

    def get(self, url: str) -> str:
        self.calls.append("get")
        self.urls.append(url)
        return SAMPLE_FEED


def test_wait_is_called_before_every_request() -> None:
    arxiv = RecordingArxiv()
    client = ArxivClient(get=arxiv.get, wait=arxiv.wait)

    client.search(["provenance"])
    client.search(["knowledge graph"])

    assert arxiv.calls == ["wait", "get", "wait", "get"]


def test_network_guard_refuses_real_connections() -> None:
    with pytest.raises(AssertionError, match="real network"):
        urllib.request.urlopen("https://export.arxiv.org/api/query")


def test_search_asks_the_arxiv_api_for_at_most_max_results() -> None:
    arxiv = RecordingArxiv()

    ArxivClient(get=arxiv.get, wait=arxiv.wait).search(["provenance"], max_results=5, days=7)

    (url,) = arxiv.urls
    parts = urlsplit(url)
    assert f"{parts.scheme}://{parts.netloc}{parts.path}" == "https://export.arxiv.org/api/query"
    params = parse_qs(parts.query)
    assert params["max_results"] == ["5"]
    assert params["search_query"] == [
        '(ti:"provenance" OR abs:"provenance") AND submittedDate:[202612090000 TO 202612162359]'
    ]


def one_entry_feed(
    title: str = "GraphRAGProv: GraphRAG Meets How-Provenance",
    entry_id: str = "http://arxiv.org/abs/2610.37237v2",
    link: str = '<link href="http://arxiv.org/abs/2610.37237v2" rel="alternate" type="text/html"/>',
) -> str:
    """A minimal arXiv Atom feed with one paper, for edge cases the sample feed lacks."""
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xmlns:arxiv="http://arxiv.org/schemas/atom">
  <entry>
    <id>{entry_id}</id>
    <title>{title}</title>
    {link}
    <published>2026-12-14T08:15:00Z</published>
    <author><name>Wadie El Amrani</name></author>
    <category term="cs.AI" scheme="http://arxiv.org/schemas/atom"/>
    <arxiv:primary_category term="cs.AI"/>
  </entry>
</feed>"""


def test_title_whitespace_is_cleaned_and_capitalisation_kept() -> None:
    feed = one_entry_feed(title="  GraphRAGProv:\n      GraphRAG Meets   How-Provenance\n")

    (paper,) = parse_feed(feed, retrieved_at=NOW)

    assert paper.title == "GraphRAGProv: GraphRAG Meets How-Provenance"


def test_every_sample_paper_has_a_title_and_an_https_arxiv_link() -> None:
    for paper in sample_papers():
        assert paper.title
        assert paper.source_url.startswith("https://arxiv.org/abs/")


def test_http_link_becomes_https_and_id_ignores_the_version() -> None:
    (paper,) = parse_feed(one_entry_feed(), retrieved_at=NOW)

    assert paper.source_url == "https://arxiv.org/abs/2610.37237v2"
    assert paper.id == "arxiv-2610.37237"
    assert paper.source_label == "arXiv 2610.37237"


def test_paper_tells_when_it_was_published_and_keeps_its_categories() -> None:
    papers = {paper.id: paper for paper in sample_papers()}

    paper = papers["arxiv-2611.00128"]
    assert paper.reason == "Published Thu 29 Oct"
    assert paper.labels == ["cs.DB", "cs.AI"]
    assert paper.retrieved_at == NOW
    assert paper.raw["authors"] == [
        "Jingcheng Wu",
        "Ratan Bahadur Thapa",
        "Daniel Hernández",
        "Steffen Staab",
    ]


def test_published_date_is_the_berlin_calendar_day() -> None:
    feed = one_entry_feed().replace("2026-12-14T08:15:00Z", "2026-12-14T23:30:00Z")

    (paper,) = parse_feed(feed, retrieved_at=NOW)

    assert paper.reason == "Published Tue 15 Dec"


def test_arxiv_error_answer_becomes_a_clear_error_not_a_paper() -> None:
    error_feed = """<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <id>http://arxiv.org/api/errors#max_results_must_be_less_than_30000</id>
    <title>Error</title>
    <summary>max_results must be less than 30000</summary>
    <link href="http://arxiv.org/api/errors#max_results_must_be_less_than_30000" rel="alternate"/>
  </entry>
</feed>"""

    with pytest.raises(ArxivError, match="arXiv refused the search: max_results must be less"):
        parse_feed(error_feed, retrieved_at=NOW)


def test_unreadable_answer_becomes_a_clear_error() -> None:
    with pytest.raises(ArxivError, match="not a readable arXiv feed"):
        parse_feed("<html><body>502 Bad Gateway", retrieved_at=NOW)


def test_empty_feed_means_no_new_papers() -> None:
    empty = '<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"></feed>'

    assert parse_feed(empty, retrieved_at=NOW) == []


@pytest.mark.parametrize(
    "broken_feed",
    [
        one_entry_feed(link="", entry_id=""),
        one_entry_feed(
            link='<link href="https://example.org/paper" rel="alternate" type="text/html"/>'
        ),
        one_entry_feed(title="   "),
    ],
    ids=["no link", "link outside arXiv", "no title"],
)
def test_paper_without_arxiv_link_or_title_is_left_out(broken_feed: str) -> None:
    assert parse_feed(broken_feed, retrieved_at=NOW) == []


def test_paper_without_link_element_uses_its_arxiv_id_page() -> None:
    (paper,) = parse_feed(one_entry_feed(link=""), retrieved_at=NOW)

    assert paper.source_url == "https://arxiv.org/abs/2610.37237v2"


def test_keywords_are_cleaned_so_they_cannot_break_the_query() -> None:
    query = build_query(['  graph "RAG"\n ', "", "   "], days=7)

    assert parse_qs(query)["search_query"] == [
        '(ti:"graph RAG" OR abs:"graph RAG") AND submittedDate:[202612090000 TO 202612162359]'
    ]


@pytest.mark.parametrize(
    ("keywords", "max_results", "days", "message"),
    [
        ([], 20, 30, "at least one keyword"),
        (["  ", '""'], 20, 30, "at least one keyword"),
        (["provenance"], 20, 0, "days must be 1 or more"),
        (["provenance"], 0, 30, "max_results must be between 1 and 2000"),
        (["provenance"], 2001, 30, "max_results must be between 1 and 2000"),
    ],
    ids=["no keywords", "blank keywords", "zero days", "zero results", "too many results"],
)
def test_impossible_search_is_refused_before_any_request(
    keywords: list[str], max_results: int, days: int, message: str
) -> None:
    arxiv = RecordingArxiv()

    with pytest.raises(ValueError, match=message):
        ArxivClient(get=arxiv.get, wait=arxiv.wait).search(keywords, max_results, days)

    assert arxiv.calls == []


def test_fixture_mode_reads_the_sample_feed_instead_of_the_network() -> None:
    papers = ArxivClient(get=fixture_get).search(["provenance", "knowledge graph"])

    assert [paper.source_label for paper in papers] == [
        "arXiv 2611.00128",
        "arXiv 2610.37237",
        "arXiv 2611.33174",
        "arXiv 2608.29606",
        "arXiv 2608.21418",
    ]


@pytest.mark.parametrize(
    "published",
    ["", "<published>someday</published>", "<published>2026-12-14T08:15:00</published>"],
    ids=["missing", "not a date", "no timezone"],
)
def test_paper_without_a_readable_date_is_kept_without_reason(published: str) -> None:
    feed = one_entry_feed().replace("<published>2026-12-14T08:15:00Z</published>", published)

    (paper,) = parse_feed(feed, retrieved_at=NOW)

    assert paper.title == "GraphRAGProv: GraphRAG Meets How-Provenance"
    assert paper.reason is None


def test_feed_text_that_looks_like_a_file_path_is_never_opened() -> None:
    sample_path = get_settings().fixtures_dir / "arxiv" / "sample_feed.xml"
    assert sample_path.is_file()

    with pytest.raises(ArxivError, match="not a readable arXiv feed"):
        parse_feed(str(sample_path), retrieved_at=NOW)


def test_old_style_arxiv_number_gives_an_id_without_slash() -> None:
    feed = one_entry_feed(
        entry_id="http://arxiv.org/abs/cs/0112017v1",
        link='<link href="http://arxiv.org/abs/cs/0112017v1" rel="alternate" type="text/html"/>',
    )

    (paper,) = parse_feed(feed, retrieved_at=NOW)

    assert paper.id == "arxiv-cs-0112017"
    assert paper.source_label == "arXiv cs/0112017"
    assert paper.source_url == "https://arxiv.org/abs/cs/0112017v1"
