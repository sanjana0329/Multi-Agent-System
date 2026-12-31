"""Knowledge-graph store on Apache Jena Fuseki (TDB2 dataset, one named graph per run).

Fuseki is only reachable inside the Docker network; it is never exposed through Caddy.
"""

import re
from collections.abc import Callable
from typing import Any

import httpx
from rdflib import Graph

from kyudo_api.contracts import Provenance

ToProvenance = Callable[[Graph, str], Provenance | None]
SAFE_ID = re.compile(r"[A-Za-z0-9._:-]{1,200}")


class KgStoreError(Exception):
    """Fuseki failed or is unreachable; the message says which."""


def run_graph_iri(run_id: str) -> str:
    """Named graph for one run."""
    return f"urn:kyudo:run:{run_id}"


def group_graph_iri(group_slug: str) -> str:
    """Named graph for facts that belong to the group as a whole."""
    return f"urn:kyudo:group:{group_slug}"


def _default_to_provenance(graph: Graph, fact_id: str) -> Provenance | None:
    from kyudo_api.kg.mapping import provenance_from_graph

    return provenance_from_graph(graph, fact_id)


class FusekiStore:
    """Writes run graphs, answers SPARQL queries and reads provenance."""

    def __init__(
        self,
        base_url: str,
        dataset: str,
        admin_password: str,
        http: httpx.AsyncClient,
        to_provenance: ToProvenance = _default_to_provenance,
    ) -> None:
        """Talk to Fuseki at `base_url`; `to_provenance` maps a fact's triples."""
        self._base = base_url.rstrip("/")
        self._dataset = dataset
        self._auth = httpx.BasicAuth("admin", admin_password)
        self._http = http
        self._to_provenance = to_provenance

    async def _send(self, method: str, path: str, **kwargs: Any) -> httpx.Response:
        try:
            response = await self._http.request(
                method, f"{self._base}{path}", auth=self._auth, timeout=30, **kwargs
            )
        except httpx.HTTPError as exc:
            raise KgStoreError(f"Fuseki is not reachable at {self._base}") from exc
        if response.status_code in (401, 403):
            raise KgStoreError("Fuseki refused the password: check FUSEKI_ADMIN_PASSWORD")
        if response.status_code == 404:
            raise KgStoreError(
                f"Fuseki has no dataset {self._dataset!r}: check infra/fuseki/kyudo.ttl"
            )
        if response.status_code >= 400:
            raise KgStoreError(f"Fuseki answered HTTP {response.status_code} for {path}")
        return response

    async def check_dataset(self) -> None:
        """Raise a clear KgStoreError unless the dataset answers with our password."""
        await self._send(
            "POST",
            f"/{self._dataset}/query",
            data={"query": "ASK {}"},
            headers={"Accept": "application/sparql-results+json"},
        )

    async def write_graph(self, graph_iri: str, graph: Graph) -> None:
        """Replace one named graph with `graph`."""
        await self._send_turtle("PUT", graph_iri, graph)

    async def add_to_graph(self, graph_iri: str, graph: Graph) -> None:
        """Add `graph`'s triples to one named graph (each agent adds its facts to the run)."""
        await self._send_turtle("POST", graph_iri, graph)

    async def _send_turtle(self, method: str, graph_iri: str, graph: Graph) -> None:
        await self._send(
            method,
            f"/{self._dataset}/data",
            params={"graph": graph_iri},
            content=graph.serialize(format="turtle").encode(),
            headers={"Content-Type": "text/turtle; charset=utf-8"},
        )

    async def query(self, sparql: str) -> list[dict[str, str]]:
        """Run a SELECT query; each row maps variable names to plain values."""
        response = await self._send(
            "POST",
            f"/{self._dataset}/query",
            data={"query": sparql},
            headers={"Accept": "application/sparql-results+json"},
        )
        bindings = response.json().get("results", {}).get("bindings", [])
        return [{var: cell["value"] for var, cell in row.items()} for row in bindings]

    async def construct(self, sparql: str) -> Graph:
        """Run a CONSTRUCT query and return the resulting graph."""
        response = await self._send(
            "POST",
            f"/{self._dataset}/query",
            data={"query": sparql},
            headers={"Accept": "text/turtle"},
        )
        graph = Graph()
        if response.text.strip():
            graph.parse(data=response.text, format="turtle")
        return graph

    async def run_graph(self, run_id: str) -> Graph:
        """Every triple one run stored (its facts and their provenance); empty if none yet."""
        if not SAFE_ID.fullmatch(run_id):
            raise KgStoreError(f"{run_id[:40]!r} is not a valid run id")
        return await self.construct(
            f"CONSTRUCT {{ ?s ?p ?o }} WHERE {{ GRAPH <{run_graph_iri(run_id)}> {{ ?s ?p ?o }} }}"
        )

    async def provenance(self, fact_id: str) -> Provenance | None:
        """Provenance of one fact from any run graph, or None if it is unknown."""
        if not SAFE_ID.fullmatch(fact_id):
            raise KgStoreError(f"{fact_id[:40]!r} is not a valid fact id")
        fact = f"urn:kyudo:fact:{fact_id}"
        graph = await self.construct(
            f"CONSTRUCT {{ <{fact}> ?p ?o }} WHERE {{ GRAPH ?g {{ <{fact}> ?p ?o }} }}"
        )
        if len(graph) == 0:
            return None
        return self._to_provenance(graph, fact_id)
