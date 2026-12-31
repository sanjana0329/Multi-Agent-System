# Owner: M09 Tirth · Phase 3
"""Knowledge-graph export for the live Cytoscape view."""

from typing import Any
from urllib.parse import urlsplit

from rdflib import RDFS, Graph

from kyudo_api.kg.mapping import AGENT_PREFIX, FACT_PREFIX
from kyudo_api.kg.vocab import WAS_ATTRIBUTED_TO, WAS_DERIVED_FROM

SOURCE_PREFIX = "src-"


def graph_to_elements(graph: Graph) -> dict[str, list[dict[str, Any]]]:
    """Return {'nodes': [...], 'edges': [...]} for Cytoscape."""
    facts: list[dict[str, Any]] = []
    for fact, agent in graph.subject_objects(WAS_ATTRIBUTED_TO):
        fact_id = str(fact).removeprefix(FACT_PREFIX)
        title = graph.value(fact, RDFS.label)
        label = str(title) if title is not None else fact_id
        facts.append(
            {
                "id": fact_id,
                "label": label,
                "kind": "fact",
                "agent": str(agent).removeprefix(AGENT_PREFIX),
            }
        )

    edges: list[dict[str, Any]] = []
    sources: dict[str, dict[str, Any]] = {}
    for fact, source_url in graph.subject_objects(WAS_DERIVED_FROM):
        fact_id = str(fact).removeprefix(FACT_PREFIX)
        domain = urlsplit(str(source_url)).hostname or str(source_url)
        source_id = f"{SOURCE_PREFIX}{domain}"
        sources[source_id] = {"id": source_id, "label": domain, "kind": "source"}
        edges.append(
            {
                "id": f"e-{fact_id}",
                "source": fact_id,
                "target": source_id,
                "label": "wasDerivedFrom",
            }
        )
    return {
        "nodes": sorted(facts, key=_by_id) + sorted(sources.values(), key=_by_id),
        "edges": sorted(edges, key=_by_id),
    }


def _by_id(element: dict[str, Any]) -> str:
    """Sort key: the element id, so the view gets the same order every time."""
    return str(element["id"])
