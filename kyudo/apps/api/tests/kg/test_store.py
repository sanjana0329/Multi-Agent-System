"""Kyudo's knowledge graph lives in Fuseki: one named graph per run, read back for "Why?"."""

from datetime import UTC, datetime
from urllib.parse import parse_qs

import httpx
import pytest
from rdflib import Graph, Literal, URIRef

from kyudo_api.contracts import Provenance
from kyudo_api.kg.store import FusekiStore, KgStoreError, run_graph_iri

FACT = URIRef("urn:kyudo:fact:gitlab-issue-14")


class FakeFuseki:
    def __init__(self, responses: dict[tuple[str, str], httpx.Response]) -> None:
        self.responses = responses
        self.requests: list[httpx.Request] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        return self.responses.get((request.method, request.url.path), httpx.Response(200))


def store_with(fake: FakeFuseki, **kwargs: object) -> FusekiStore:
    client = httpx.AsyncClient(transport=httpx.MockTransport(fake))
    return FusekiStore("http://fuseki:3030", "kyudo", "admin-pw", client, **kwargs)  # type: ignore[arg-type]


def test_run_graph_iri_is_stable() -> None:
    assert run_graph_iri("run-3f9a1c2b7d4e") == "urn:kyudo:run:run-3f9a1c2b7d4e"


async def test_write_graph_replaces_the_named_graph_with_turtle() -> None:
    fake = FakeFuseki({})
    graph = Graph()
    graph.add((FACT, URIRef("http://www.w3.org/2000/01/rdf-schema#label"), Literal("#14 Fix SSE")))
    await store_with(fake).write_graph(run_graph_iri("run-1"), graph)
    request = fake.requests[0]
    assert request.method == "PUT"
    assert request.url.path == "/kyudo/data"
    assert request.url.params["graph"] == "urn:kyudo:run:run-1"
    assert request.headers["content-type"].startswith("text/turtle")
    assert b"#14 Fix SSE" in request.content
    assert request.headers["authorization"].startswith("Basic ")


async def test_query_returns_rows_of_plain_values() -> None:
    body = {
        "head": {"vars": ["fact", "label"]},
        "results": {
            "bindings": [
                {
                    "fact": {"type": "uri", "value": str(FACT)},
                    "label": {"type": "literal", "value": "#14"},
                }
            ]
        },
    }
    fake = FakeFuseki({("POST", "/kyudo/query"): httpx.Response(200, json=body)})
    rows = await store_with(fake).query("SELECT ?fact ?label WHERE { ?fact ?p ?label }")
    assert rows == [{"fact": str(FACT), "label": "#14"}]
    assert "SELECT ?fact" in parse_qs(fake.requests[0].content.decode())["query"][0]


async def test_fuseki_error_becomes_a_clear_store_error() -> None:
    fake = FakeFuseki({("POST", "/kyudo/query"): httpx.Response(500, text="boom")})
    with pytest.raises(KgStoreError, match="Fuseki answered HTTP 500"):
        await store_with(fake).query("SELECT * WHERE { ?s ?p ?o }")


async def test_unreachable_fuseki_becomes_a_clear_store_error() -> None:
    def refuse(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refused")

    store = FusekiStore(
        "http://fuseki:3030",
        "kyudo",
        "pw",
        httpx.AsyncClient(transport=httpx.MockTransport(refuse)),
    )
    with pytest.raises(KgStoreError, match="Fuseki is not reachable"):
        await store.query("SELECT * WHERE { ?s ?p ?o }")


async def test_provenance_reads_the_facts_triples_and_maps_them() -> None:
    turtle = f"<{FACT}> <http://www.w3.org/ns/prov#wasDerivedFrom> <https://gitlab.example.org/x> ."
    fake = FakeFuseki(
        {
            ("POST", "/kyudo/query"): httpx.Response(
                200, text=turtle, headers={"content-type": "text/turtle"}
            )
        }
    )
    expected = Provenance(
        fact_id="gitlab-issue-14",
        source_url="https://gitlab.example.org/x",
        source_label="GitLab #14",
        agent="project",
        retrieved_at=datetime(2026, 12, 14, tzinfo=UTC),
        confidence=1,
        verification="not_checked",
    )
    seen: list[int] = []

    def to_provenance(graph: Graph, fact_id: str) -> Provenance | None:
        seen.append(len(graph))
        return expected

    store = store_with(fake, to_provenance=to_provenance)
    assert await store.provenance("gitlab-issue-14") == expected
    assert seen == [1]
    assert (
        "urn:kyudo:fact:gitlab-issue-14" in parse_qs(fake.requests[0].content.decode())["query"][0]
    )


async def test_provenance_of_an_unknown_fact_is_none() -> None:
    fake = FakeFuseki(
        {
            ("POST", "/kyudo/query"): httpx.Response(
                200, text="", headers={"content-type": "text/turtle"}
            )
        }
    )
    store = store_with(fake, to_provenance=lambda g, f: pytest.fail("must not map an empty graph"))
    assert await store.provenance("nope") is None


async def test_check_dataset_passes_when_the_kyudo_dataset_answers() -> None:
    fake = FakeFuseki({("POST", "/kyudo/query"): httpx.Response(200, json={"boolean": True})})
    await store_with(fake).check_dataset()
    assert "ASK" in parse_qs(fake.requests[0].content.decode())["query"][0]


async def test_check_dataset_explains_a_missing_dataset_or_wrong_password() -> None:
    missing = FakeFuseki({("POST", "/kyudo/query"): httpx.Response(404)})
    with pytest.raises(KgStoreError, match="has no dataset 'kyudo'"):
        await store_with(missing).check_dataset()
    locked = FakeFuseki({("POST", "/kyudo/query"): httpx.Response(401)})
    with pytest.raises(KgStoreError, match="FUSEKI_ADMIN_PASSWORD"):
        await store_with(locked).check_dataset()


async def test_fact_ids_that_could_inject_sparql_are_refused() -> None:
    fake = FakeFuseki({})
    with pytest.raises(KgStoreError, match="not a valid fact id"):
        await store_with(fake).provenance("x> ?p ?o } ; DROP ALL ; #")
    assert fake.requests == []


async def test_add_to_graph_merges_into_the_named_graph_instead_of_replacing_it() -> None:
    fake = FakeFuseki({})
    graph = Graph()
    graph.add((FACT, URIRef("http://www.w3.org/2000/01/rdf-schema#label"), Literal("#14 Fix SSE")))

    await store_with(fake).add_to_graph(run_graph_iri("run-1"), graph)

    request = fake.requests[0]
    assert request.method == "POST"
    assert request.url.path == "/kyudo/data"
    assert parse_qs(request.url.query.decode())["graph"] == ["urn:kyudo:run:run-1"]
    assert request.headers["Content-Type"] == "text/turtle; charset=utf-8"
    assert len(Graph().parse(data=request.content.decode(), format="turtle")) == 1


async def test_run_graph_reads_only_that_runs_named_graph() -> None:
    turtle = f'<{FACT}> <http://www.w3.org/2000/01/rdf-schema#label> "#14 Fix SSE" .'
    fake = FakeFuseki(
        {
            ("POST", "/kyudo/query"): httpx.Response(
                200, text=turtle, headers={"content-type": "text/turtle"}
            )
        }
    )

    graph = await store_with(fake).run_graph("run-1")

    assert len(graph) == 1
    query = parse_qs(fake.requests[0].content.decode())["query"][0]
    assert "GRAPH <urn:kyudo:run:run-1>" in query


async def test_run_ids_that_could_inject_sparql_are_refused() -> None:
    fake = FakeFuseki({})
    with pytest.raises(KgStoreError, match="not a valid run id"):
        await store_with(fake).run_graph("x> { ?s ?p ?o } } ; DROP ALL ; #")
    assert fake.requests == []
