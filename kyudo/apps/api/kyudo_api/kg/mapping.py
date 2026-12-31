# Owner: M09 Tirth · Phase 2
"""Finding <-> RDF mapping with PROV-O provenance."""

from decimal import Decimal

from rdflib import DCTERMS, PROV, RDF, RDFS, Graph, Literal, URIRef

from kyudo_api.contracts import AgentName, Finding, Provenance
from kyudo_api.kg.store import run_graph_iri
from kyudo_api.kg.vocab import (
    ABOUT,
    CONFIDENCE,
    DUE_DATE,
    FINDING_CLASSES,
    GENERATED_AT_TIME,
    KY,
    REASON,
    VERIFICATION,
    WAS_ATTRIBUTED_TO,
    WAS_DERIVED_FROM,
)

FACT_PREFIX = "urn:kyudo:fact:"
AGENT_PREFIX = "urn:kyudo:agent:"
PERSON_PREFIX = "urn:kyudo:person:"

# The short source name ("GitLab #14") sits directly on the fact, so the store's
# `<fact> ?p ?o` query brings it back together with the rest of the provenance.
SOURCE_LABEL = DCTERMS.bibliographicCitation


def fact_iri(fact_id: str) -> URIRef:
    """Stable IRI for a fact: urn:kyudo:fact:<id>."""
    return URIRef(f"{FACT_PREFIX}{fact_id}")


def agent_iri(agent: AgentName) -> URIRef:
    """IRI of the agent that found a fact: urn:kyudo:agent:<name>."""
    return URIRef(f"{AGENT_PREFIX}{agent}")


def person_iri(person_id: str) -> URIRef:
    """IRI of a group member a fact is about: urn:kyudo:person:<id>."""
    return URIRef(f"{PERSON_PREFIX}{person_id}")


def finding_to_graph(finding: Finding, run_id: str) -> Graph:
    """Turn a Finding into an RDF graph with its PROV-O links."""
    graph = Graph(identifier=URIRef(run_graph_iri(run_id)))
    graph.bind("ky", KY)
    graph.bind("prov", PROV)
    fact = fact_iri(finding.id)
    graph.add((fact, RDF.type, FINDING_CLASSES[finding.kind]))
    graph.add((fact, RDF.type, PROV.Entity))
    graph.add((fact, RDFS.label, Literal(finding.title)))
    if finding.due is not None:
        graph.add((fact, DUE_DATE, Literal(finding.due)))
    if finding.reason is not None:
        graph.add((fact, REASON, Literal(finding.reason)))
    for person_id in finding.people:
        graph.add((fact, ABOUT, person_iri(person_id)))
    # An empty URL would become `<>`, which readers resolve to a real-looking link.
    # Leaving it out lets the SHACL shape reject the fact: no source, no statement.
    if finding.source_url:
        graph.add((fact, WAS_DERIVED_FROM, URIRef(finding.source_url)))
    graph.add((fact, SOURCE_LABEL, Literal(finding.source_label)))
    graph.add((fact, WAS_ATTRIBUTED_TO, agent_iri(finding.agent)))
    graph.add((fact, GENERATED_AT_TIME, Literal(finding.retrieved_at)))
    graph.add((fact, CONFIDENCE, Literal(Decimal(str(finding.confidence)))))
    return graph


def provenance_from_graph(graph: Graph, fact_id: str) -> Provenance | None:
    """Read the provenance of one fact back from a graph."""
    fact = fact_iri(fact_id)
    if (fact, None, None) not in graph:
        return None
    # Pydantic checks every value (agent name, aware datetime, 0..1) and names what is wrong.
    return Provenance.model_validate(
        {
            "fact_id": fact_id,
            # No source link means an empty source_url, which the Evidence Checker removes.
            "source_url": str(graph.value(fact, WAS_DERIVED_FROM, default=Literal(""))),
            "source_label": str(graph.value(fact, SOURCE_LABEL, default=Literal(""))),
            "agent": str(graph.value(fact, WAS_ATTRIBUTED_TO)).removeprefix(AGENT_PREFIX),
            "retrieved_at": _python_value(graph, fact, GENERATED_AT_TIME),
            "confidence": _python_value(graph, fact, CONFIDENCE),
            "verification": _python_value(graph, fact, VERIFICATION, default="not_checked"),
        }
    )


def _python_value(graph: Graph, fact: URIRef, predicate: URIRef, default: object = None) -> object:
    """The Python value of one literal on `fact` (datetime, Decimal, str), or `default`."""
    value = graph.value(fact, predicate)
    return value.toPython() if isinstance(value, Literal) else default
