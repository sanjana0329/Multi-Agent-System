"""DBLP client: publication and venue parsers and the rate-limited search (no network)."""

import json
import socket
import urllib.request
from datetime import UTC, datetime
from urllib.parse import parse_qs, urlsplit

import pytest

from kyudo_api.connectors import dblp_client
from kyudo_api.connectors.dblp_client import (
    DblpClient,
    DblpError,
    VenueHit,
    fixture_get,
    parse_publications,
    parse_venues,
)
from kyudo_api.contracts import Finding
from kyudo_api.util.fixtures import load_fixture

# Fixtures are built around the week of Mon 14 Dec 2026.
NOW = datetime(2026, 12, 16, 9, 30, tzinfo=UTC)
PUBLICATIONS_JSON = json.dumps(load_fixture("dblp/publ_provenance.json"), ensure_ascii=False)
VENUES_JSON = json.dumps(load_fixture("dblp/venue_search.json"), ensure_ascii=False)


@pytest.fixture(autouse=True)
def fixed_clock(monkeypatch: pytest.MonkeyPatch) -> None:
    """Every test sees the same 'now', so results never depend on today."""
    monkeypatch.setattr(dblp_client, "_utc_now", lambda: NOW)


@pytest.fixture(autouse=True)
def no_network(monkeypatch: pytest.MonkeyPatch) -> None:
    """Any real connection attempt fails the test: DBLP is only ever reached via `get`."""

    def refuse(*_args: object, **_kwargs: object) -> None:
        raise AssertionError("A test tried to use the real network.")

    monkeypatch.setattr(socket.socket, "connect", refuse)
    monkeypatch.setattr(socket, "create_connection", refuse)


class RecordingDblp:
    """Fake DBLP: answers with the recorded searches and records every wait() and get(url)."""

    def __init__(self) -> None:
        self.calls: list[str] = []
        self.urls: list[str] = []

    def wait(self) -> None:
        self.calls.append("wait")

    def get(self, url: str) -> str:
        self.calls.append("get")
        self.urls.append(url)
        return VENUES_JSON if "/search/venue/" in url else PUBLICATIONS_JSON


def sample_papers() -> dict[str, Finding]:
    """The recorded publication search, parsed as if read at NOW, by Finding id."""
    return {paper.id: paper for paper in parse_publications(PUBLICATIONS_JSON, retrieved_at=NOW)}


def test_publication_sample_parses_single_author_object_as_a_list() -> None:
    papers = sample_papers()

    assert len(papers) == 30
    assert {paper.kind for paper in papers.values()} == {"paper"}
    assert {paper.agent for paper in papers.values()} == {"research"}
    single_author = papers["dblp-conf-graph-Kuczera20"]
    assert single_author.summary == "Andreas Kuczera · GRAPH 2020"


def test_venue_sample_parses() -> None:
    venues = parse_venues(VENUES_JSON)

    assert len(venues) == 10
    assert venues[0] == VenueHit(
        name="International Semantic Web Conference (ISWC)",
        acronym="ISWC",
        dblp_url="https://dblp.org/db/conf/semweb/index.html",
        type="Conference or Workshop",
    )
    assert [venue.acronym for venue in venues[:3]] == ["ISWC", "ER", "ESWC"]


def one_hit_json(**info: object) -> str:
    """A DBLP publication answer with one hit; `info` fields replace the defaults."""
    defaults: dict[str, object] = {
        "authors": {"author": {"@pid": "183/0564", "text": "Andreas Kuczera"}},
        "title": "TEI Beyond XML - Digital Scholarly Editions as Provenance Knowledge Graphs 101.",
        "venue": "GRAPH",
        "year": "2020",
        "type": "Conference and Workshop Papers",
        "key": "conf/graph/Kuczera20",
        "url": "https://dblp.org/rec/conf/graph/Kuczera20",
    }
    hit = {"@id": "1", "info": {**defaults, **info}}
    return json.dumps({"result": {"status": {"@code": "200"}, "hits": {"hit": [hit]}}})


def test_html_entities_in_titles_are_decoded() -> None:
    answer = one_hit_json(
        title="Linking &amp; Querying: Provenance &lt;-&gt; RDF &quot;Graphs&quot;"
    )

    (paper,) = parse_publications(answer, retrieved_at=NOW)

    assert paper.title.startswith('Linking & Querying: Provenance <-> RDF "Graphs"')


def test_wait_is_called_before_every_request() -> None:
    dblp = RecordingDblp()
    client = DblpClient(get=dblp.get, wait=dblp.wait)

    client.search_publications("provenance knowledge graph")
    client.search_venues("semantic web")
    client.search_publications("research data")

    assert dblp.calls == ["wait", "get", "wait", "get", "wait", "get"]


def test_network_guard_refuses_real_connections() -> None:
    with pytest.raises(AssertionError, match="real network"):
        urllib.request.urlopen("https://dblp.org/search/publ/api")


def test_publication_search_asks_dblp_for_json_and_at_most_max_results() -> None:
    dblp = RecordingDblp()

    papers = DblpClient(get=dblp.get, wait=dblp.wait).search_publications("provenance", 5)

    (url,) = dblp.urls
    parts = urlsplit(url)
    assert f"{parts.scheme}://{parts.netloc}{parts.path}" == "https://dblp.org/search/publ/api"
    assert parse_qs(parts.query) == {"q": ["provenance"], "h": ["5"], "format": ["json"]}
    assert {paper.retrieved_at for paper in papers} == {NOW}


def test_venue_search_asks_the_dblp_venue_api_for_json() -> None:
    dblp = RecordingDblp()

    DblpClient(get=dblp.get, wait=dblp.wait).search_venues("semantic web")

    (url,) = dblp.urls
    parts = urlsplit(url)
    assert f"{parts.scheme}://{parts.netloc}{parts.path}" == "https://dblp.org/search/venue/api"
    assert parse_qs(parts.query) == {"q": ["semantic web"], "format": ["json"]}


def test_author_names_lose_dblp_numbers_and_long_lists_end_in_et_al() -> None:
    papers = sample_papers()

    assert papers["dblp-conf-kgcw-HahnME26"].summary == (
        "Florian Hahn, Michael Martin, Eric Engels · KGCW@ESWC 2026"
    )
    assert papers["dblp-conf-hhai-ShoileeBOL26"].summary == (
        "Sarah Binta Alam Shoilee, Victor de Boer, Jacco van Ossenbruggen et al. · HHAI 2026"
    )
    assert papers["dblp-data-12-BikimJA26a"].summary == (
        "Jean Petit Bikim, Azanzi Jiomekong, Charles Loic Njiosseu et al. · 2026"
    )


def test_author_names_keep_their_accents() -> None:
    answer = one_hit_json(
        authors={"author": [{"text": "Jörg Beispiel"}, {"text": "Renée Muster-Öztürk 0002"}]}
    )

    (paper,) = parse_publications(answer, retrieved_at=NOW)

    assert paper.summary == "Jörg Beispiel, Renée Muster-Öztürk · GRAPH 2020"


def test_every_sample_paper_has_a_title_and_an_https_dblp_link() -> None:
    for paper in sample_papers().values():
        assert paper.title
        assert paper.source_url.startswith("https://dblp.org/")


def test_paper_shows_tidy_title_source_chip_and_type() -> None:
    paper = sample_papers()["dblp-conf-graph-Kuczera20"]

    assert paper.title == (
        "TEI Beyond XML - Digital Scholarly Editions as Provenance Knowledge Graphs 101"
    )
    assert paper.source_url == "https://dblp.org/rec/conf/graph/Kuczera20"
    assert paper.source_label == "DBLP · GRAPH 2020"
    assert paper.labels == ["Conference and Workshop Papers"]
    assert paper.retrieved_at == NOW


@pytest.mark.parametrize(
    ("dblp_title", "shown_title"),
    [
        ("Is Provenance Enough?", "Is Provenance Enough?"),
        ("Graphs, Rules, Etc...", "Graphs, Rules, Etc..."),
        ("Provenance for Knowledge Graphs.", "Provenance for Knowledge Graphs"),
    ],
)
def test_only_dblps_closing_full_stop_is_removed(dblp_title: str, shown_title: str) -> None:
    (paper,) = parse_publications(one_hit_json(title=dblp_title), retrieved_at=NOW)

    assert paper.title == shown_title


@pytest.mark.parametrize(
    ("answer", "message"),
    [
        ("<html><body>503 Service Unavailable</body></html>", "not a readable DBLP answer"),
        ('{"unexpected": true}', "not a readable DBLP answer"),
        ('{"result": {"status": "OK"}}', "not a readable DBLP answer"),
        (
            '{"result": {"status": {"@code": "500", "text": "Internal Server Error"}}}',
            "DBLP refused the search: 500 Internal Server Error",
        ),
    ],
    ids=["html page", "wrong json", "status not an object", "dblp error status"],
)
def test_unusable_dblp_answer_becomes_a_clear_error(answer: str, message: str) -> None:
    with pytest.raises(DblpError, match=message):
        parse_publications(answer, retrieved_at=NOW)
    with pytest.raises(DblpError, match=message):
        parse_venues(answer)


def test_search_without_hits_means_no_papers() -> None:
    no_hits = '{"result": {"status": {"@code": "200", "text": "OK"}, "hits": {"@total": "0"}}}'
    null_hits = '{"result": {"status": {"@code": "200", "text": "OK"}, "hits": null}}'

    assert parse_publications(no_hits, retrieved_at=NOW) == []
    assert parse_venues(null_hits) == []


@pytest.mark.parametrize(
    "broken",
    [{"url": None}, {"url": "https://example.org/paper"}, {"title": "   "}, {"key": None}],
    ids=["no link", "link outside DBLP", "no title", "no DBLP key"],
)
def test_paper_without_dblp_link_or_title_is_left_out(broken: dict[str, object]) -> None:
    assert parse_publications(one_hit_json(**broken), retrieved_at=NOW) == []


def test_venue_without_name_or_dblp_link_is_left_out() -> None:
    venues = {
        "result": {
            "status": {"@code": "200"},
            "hits": {
                "hit": [
                    {"info": {"venue": "", "url": "https://dblp.org/db/conf/x/index.html"}},
                    {"info": {"venue": "Somewhere", "url": "https://example.org/venue"}},
                    {"info": {"venue": "ESWC", "url": "https://dblp.org/db/conf/esws/index.html"}},
                ]
            },
        }
    }

    (venue,) = parse_venues(json.dumps(venues))

    assert venue == VenueHit(
        name="ESWC", acronym=None, dblp_url="https://dblp.org/db/conf/esws/index.html", type=""
    )


def test_venue_list_and_numeric_year_read_naturally() -> None:
    answer = one_hit_json(venue=["KGCW@ESWC", "ESWC (Satellite Events)"], year=2026)

    (paper,) = parse_publications(answer, retrieved_at=NOW)

    assert paper.summary == "Andreas Kuczera · KGCW@ESWC, ESWC (Satellite Events) 2026"


def test_raw_keeps_dblp_names_ids_and_doi_for_debugging() -> None:
    paper = sample_papers()["dblp-journals-semweb-0001RS24"]

    assert paper.raw == {
        "key": "journals/semweb/0001RS24",
        "doi_url": "https://doi.org/10.3233/SW-233467",
        "authors": [
            {"name": "Gabriel Amaral 0001", "pid": "212/6674"},
            {"name": "Odinaldo Rodrigues", "pid": "77/5132"},
            {"name": "Elena Simperl", "pid": "p/ElenaPaslaruBontasSimperl"},
        ],
    }


@pytest.mark.parametrize(
    ("query", "max_results", "message"),
    [
        ("", 20, "needs a search text"),
        ("   ", 20, "needs a search text"),
        ("provenance", 0, "max_results must be between 1 and 1000"),
        ("provenance", 1001, "max_results must be between 1 and 1000"),
    ],
    ids=["empty", "blank", "zero results", "too many results"],
)
def test_impossible_publication_search_is_refused_before_any_request(
    query: str, max_results: int, message: str
) -> None:
    dblp = RecordingDblp()

    with pytest.raises(ValueError, match=message):
        DblpClient(get=dblp.get, wait=dblp.wait).search_publications(query, max_results)

    assert dblp.calls == []


def test_blank_venue_search_is_refused_before_any_request() -> None:
    dblp = RecordingDblp()

    with pytest.raises(ValueError, match="needs a search text"):
        DblpClient(get=dblp.get, wait=dblp.wait).search_venues("  ")

    assert dblp.calls == []


def test_search_text_is_tidied_before_it_is_sent() -> None:
    dblp = RecordingDblp()

    DblpClient(get=dblp.get, wait=dblp.wait).search_venues("  semantic\n web ")

    assert parse_qs(urlsplit(dblp.urls[0]).query)["q"] == ["semantic web"]


def test_fixture_mode_answers_each_search_with_its_recorded_sample() -> None:
    client = DblpClient(get=fixture_get)

    papers = client.search_publications("provenance knowledge graph")
    venues = client.search_venues("semantic web")

    assert len(papers) == 30
    assert papers[0].title.startswith("Provenance-Aware Knowledge Representation")
    assert [venue.acronym for venue in venues[:2]] == ["ISWC", "ER"]
