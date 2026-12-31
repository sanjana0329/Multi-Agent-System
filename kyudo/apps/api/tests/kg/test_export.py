"""Knowledge-graph export: facts and their sources as Cytoscape elements."""

from datetime import datetime
from zoneinfo import ZoneInfo

from rdflib import Graph

from kyudo_api.contracts import AgentName, Finding
from kyudo_api.kg.export import graph_to_elements
from kyudo_api.kg.mapping import finding_to_graph

BERLIN = ZoneInfo("Europe/Berlin")


def finding(fact_id: str, title: str, source_url: str, agent: AgentName = "project") -> Finding:
    """A fictional finding from the demo week, with only what the graph view needs."""
    return Finding(
        id=fact_id,
        kind="issue",
        title=title,
        summary=title,
        source_url=source_url,
        source_label=title,
        agent=agent,
        retrieved_at=datetime(2026, 12, 14, 9, 30, tzinfo=BERLIN),
        confidence=0.9,
    )


def store_with(*findings: Finding) -> Graph:
    """One graph holding all findings, as the knowledge-graph store returns it."""
    graph = Graph()
    for item in findings:
        graph += finding_to_graph(item, run_id="run-1")
    return graph


ISSUE_14 = finding(
    "gitlab-issue-14", "#14 Fix SSE reconnect", "https://gitlab.example.org/vsr/kyudo/-/issues/14"
)
ISSUE_17 = finding(
    "gitlab-issue-17", "#17 Provenance badge", "https://gitlab.example.org/vsr/kyudo/-/issues/17"
)
SPARQLCIRC = finding(
    "arxiv-2611.00128", "SPARQLcirc", "https://arxiv.org/abs/2611.00128", agent="research"
)


def test_each_fact_gets_one_edge_to_its_source_and_shared_sources_are_merged() -> None:
    elements = graph_to_elements(store_with(ISSUE_14, ISSUE_17, SPARQLCIRC))

    assert elements["edges"] == [
        {
            "id": "e-arxiv-2611.00128",
            "source": "arxiv-2611.00128",
            "target": "src-arxiv.org",
            "label": "wasDerivedFrom",
        },
        {
            "id": "e-gitlab-issue-14",
            "source": "gitlab-issue-14",
            "target": "src-gitlab.example.org",
            "label": "wasDerivedFrom",
        },
        {
            "id": "e-gitlab-issue-17",
            "source": "gitlab-issue-17",
            "target": "src-gitlab.example.org",
            "label": "wasDerivedFrom",
        },
    ]
    sources = [node for node in elements["nodes"] if node["kind"] == "source"]
    assert sources == [
        {"id": "src-arxiv.org", "label": "arxiv.org", "kind": "source"},
        {"id": "src-gitlab.example.org", "label": "gitlab.example.org", "kind": "source"},
    ]


def test_fact_nodes_carry_their_label_and_the_agent_that_found_them() -> None:
    elements = graph_to_elements(store_with(ISSUE_14, SPARQLCIRC))

    facts = [node for node in elements["nodes"] if node["kind"] == "fact"]
    assert facts == [
        {"id": "arxiv-2611.00128", "label": "SPARQLcirc", "kind": "fact", "agent": "research"},
        {
            "id": "gitlab-issue-14",
            "label": "#14 Fix SSE reconnect",
            "kind": "fact",
            "agent": "project",
        },
    ]


def test_a_fact_without_source_stands_alone_and_an_empty_store_gives_an_empty_view() -> None:
    room_note = finding("gitlab-issue-21", "#21 Room note", source_url="")

    elements = graph_to_elements(store_with(room_note))

    assert elements == {
        "nodes": [
            {"id": "gitlab-issue-21", "label": "#21 Room note", "kind": "fact", "agent": "project"}
        ],
        "edges": [],
    }
    assert graph_to_elements(Graph()) == {"nodes": [], "edges": []}
