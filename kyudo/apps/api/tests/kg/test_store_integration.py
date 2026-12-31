"""Fuseki integration: run with KYUDO_INTEGRATION=1, FUSEKI_URL and FUSEKI_ADMIN_PASSWORD set."""

import os

import httpx
import pytest
from rdflib import Graph, Literal, URIRef
from rdflib.namespace import RDFS

from kyudo_api.kg.mapping import finding_to_graph, provenance_from_graph
from kyudo_api.kg.store import FusekiStore, KgStoreError, run_graph_iri
from tests.services.test_why import ISSUE_14

pytestmark = pytest.mark.integration
URL = os.environ.get("FUSEKI_URL", "http://localhost:3030")
PASSWORD = os.environ.get("FUSEKI_ADMIN_PASSWORD", "")


async def test_run_graph_is_written_and_read_back() -> None:
    async with httpx.AsyncClient() as http:
        store = FusekiStore(URL, "kyudo", PASSWORD, http)
        await store.check_dataset()
        graph = Graph()
        fact = URIRef("urn:kyudo:fact:gitlab-issue-14")
        graph.add((fact, RDFS.label, Literal("#14 Fix SSE reconnect")))
        await store.write_graph(run_graph_iri("run-int-1"), graph)
        rows = await store.query(
            "SELECT ?label WHERE { GRAPH <urn:kyudo:run:run-int-1> "
            "{ <urn:kyudo:fact:gitlab-issue-14> ?p ?label } }"
        )
        assert rows == [{"label": "#14 Fix SSE reconnect"}]


async def test_wrong_password_is_explained() -> None:
    async with httpx.AsyncClient() as http:
        with pytest.raises(KgStoreError, match="FUSEKI_ADMIN_PASSWORD"):
            await FusekiStore(URL, "kyudo", "wrong-password", http).check_dataset()


async def test_run_graph_brings_back_only_that_runs_facts_with_their_provenance() -> None:
    async with httpx.AsyncClient() as http:
        store = FusekiStore(URL, "kyudo", PASSWORD, http)
        await store.add_to_graph(
            run_graph_iri("run-int-why"), finding_to_graph(ISSUE_14, "run-int-why")
        )

        graph = await store.run_graph("run-int-why")
        proof = provenance_from_graph(graph, "gitlab-issue-14")

        assert proof is not None
        assert (proof.source_label, proof.agent, proof.confidence) == ("GitLab #14", "project", 1.0)
        assert proof.retrieved_at == ISSUE_14.retrieved_at
        assert len(await store.run_graph("run-int-other")) == 0
