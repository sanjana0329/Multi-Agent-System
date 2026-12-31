"""Finding <-> RDF mapping: every fact keeps its source, agent, time and confidence."""

from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

from pyshacl import validate
from rdflib import PROV, RDF, RDFS, Graph, Literal, URIRef

from kyudo_api.contracts import Finding, Provenance
from kyudo_api.kg.mapping import finding_to_graph, provenance_from_graph
from kyudo_api.kg.vocab import KY, load_shapes

BERLIN = ZoneInfo("Europe/Berlin")
XSD_DATE = URIRef("http://www.w3.org/2001/XMLSchema#date")

ISSUE_14 = Finding(
    id="gitlab-issue-14",
    kind="issue",
    title="#14 Fix SSE reconnect",
    summary="The run view loses its live updates after a network drop.",
    due=date(2026, 12, 18),
    people=["P2", "P4"],
    labels=["bug"],
    source_url="https://gitlab.example.org/vsr/kyudo/-/issues/14",
    source_label="GitLab #14",
    agent="project",
    retrieved_at=datetime(2026, 12, 14, 9, 30, tzinfo=BERLIN),
    confidence=0.9,
    reason="due Fri 18 Dec",
)

ISSUE_14_PROVENANCE = Provenance(
    fact_id="gitlab-issue-14",
    source_url="https://gitlab.example.org/vsr/kyudo/-/issues/14",
    source_label="GitLab #14",
    agent="project",
    retrieved_at=datetime(2026, 12, 14, 9, 30, tzinfo=BERLIN),
    confidence=0.9,
    verification="not_checked",
)


def test_round_trip_keeps_source_agent_time_and_confidence() -> None:
    graph = finding_to_graph(ISSUE_14, run_id="run-1")

    assert provenance_from_graph(graph, "gitlab-issue-14") == ISSUE_14_PROVENANCE


def test_provenance_survives_the_trip_through_turtle() -> None:
    turtle = finding_to_graph(ISSUE_14, run_id="run-1").serialize(format="turtle")

    provenance = provenance_from_graph(Graph().parse(data=turtle, format="turtle"), ISSUE_14.id)

    assert provenance == ISSUE_14_PROVENANCE
    assert provenance.retrieved_at.utcoffset() == timedelta(hours=1)


def test_evidence_checker_result_is_read_back() -> None:
    graph = finding_to_graph(ISSUE_14, run_id="run-1")
    graph.add((URIRef("urn:kyudo:fact:gitlab-issue-14"), KY.verification, Literal("verified")))

    provenance = provenance_from_graph(graph, "gitlab-issue-14")

    assert provenance is not None
    assert provenance.verification == "verified"


def test_fact_without_source_reads_back_an_empty_source() -> None:
    graph = finding_to_graph(ISSUE_14, run_id="run-1")
    graph.remove((URIRef("urn:kyudo:fact:gitlab-issue-14"), PROV.wasDerivedFrom, None))

    provenance = provenance_from_graph(graph, "gitlab-issue-14")

    assert provenance is not None
    assert provenance.source_url == ""


def test_finding_with_empty_source_url_gets_no_source_link_and_fails_the_shape() -> None:
    unsourced = ISSUE_14.model_copy(update={"source_url": ""})

    graph = finding_to_graph(unsourced, run_id="run-1")
    conforms, _report_graph, _report_text = validate(graph, shacl_graph=load_shapes())

    assert graph.value(URIRef("urn:kyudo:fact:gitlab-issue-14"), PROV.wasDerivedFrom) is None
    assert not conforms


def test_graph_describes_the_finding_in_the_run_graph() -> None:
    graph = finding_to_graph(ISSUE_14, run_id="run-1")
    fact = URIRef("urn:kyudo:fact:gitlab-issue-14")

    assert graph.identifier == URIRef("urn:kyudo:run:run-1")
    assert (fact, RDF.type, KY.Issue) in graph
    assert (fact, RDF.type, PROV.Entity) in graph
    assert graph.value(fact, RDFS.label) == Literal("#14 Fix SSE reconnect")
    assert graph.value(fact, KY.dueDate) == Literal("2026-12-18", datatype=XSD_DATE)
    assert graph.value(fact, KY.reason) == Literal("due Fri 18 Dec")
    assert set(graph.objects(fact, KY.about)) == {
        URIRef("urn:kyudo:person:P2"),
        URIRef("urn:kyudo:person:P4"),
    }


def test_generated_graph_passes_the_finding_shape() -> None:
    graph = finding_to_graph(ISSUE_14, run_id="run-1")

    conforms, _report_graph, report_text = validate(graph, shacl_graph=load_shapes())

    assert conforms, report_text


def test_unknown_fact_id_returns_none() -> None:
    graph = finding_to_graph(ISSUE_14, run_id="run-1")

    assert provenance_from_graph(graph, "gitlab-issue-99") is None


def test_retrieval_time_stays_timezone_aware() -> None:
    graph = finding_to_graph(ISSUE_14, run_id="run-1")

    provenance = provenance_from_graph(graph, "gitlab-issue-14")

    assert provenance is not None
    assert provenance.retrieved_at.utcoffset() == timedelta(hours=1)
    assert provenance.retrieved_at.astimezone(UTC) == datetime(2026, 12, 14, 8, 30, tzinfo=UTC)
