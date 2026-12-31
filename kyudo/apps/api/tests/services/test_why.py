"""'Why?': the sources behind each line of a run's draft, read from that run's knowledge graph."""

from datetime import date

import pytest
from rdflib import Graph, Literal

from kyudo_api.contracts import AgendaItem, Draft, EmailDraft, Finding, IssueDraft, RemovedItem
from kyudo_api.kg.mapping import fact_iri, finding_to_graph
from kyudo_api.kg.store import KgStoreError
from kyudo_api.kg.vocab import VERIFICATION
from kyudo_api.services.runs import RunError
from kyudo_api.services.why import fact_provenance, item_provenance, run_graph_elements
from tests.graph.fakes import MONDAY_MORNING
from tests.services.fakes import MemoryRunStore

GITLAB = "https://gitlab.example.org/vsr-demo/kyudo-demo"

ISSUE_14 = Finding(
    id="gitlab-issue-14",
    kind="issue",
    title="#14 Fix SSE reconnect",
    summary="The live view loses events after a reconnect.",
    due=date(2026, 12, 18),
    people=["P2", "P4"],
    source_url=f"{GITLAB}/-/issues/14",
    source_label="GitLab #14",
    agent="project",
    retrieved_at=MONDAY_MORNING,
    confidence=1.0,
)
MINUTES = Finding(
    id="minutes-action-1",
    kind="action_item",
    title="Jonas Becker: fix the SSE reconnect before the demo",
    summary="Action item from the meeting on Thu 10 Dec.",
    source_url="https://files.example.org/vsr-demo/minutes/2026-12-10.md",
    source_label="Minutes 10 Dec",
    agent="meeting",
    retrieved_at=MONDAY_MORNING,
    confidence=0.9,
)


def checked_draft(run_id: str) -> Draft:
    return Draft(
        run_id=run_id,
        agenda=[
            AgendaItem(
                id="a1",
                text="#14 Fix SSE reconnect is due Fri 18 Dec",
                fact_ids=["gitlab-issue-14", "minutes-action-1"],
                owner="P2",
                kind="deadline",
                verification="verified",
            ),
            AgendaItem(
                id="a2",
                text="2 new papers on provenance",
                fact_ids=["gitlab-issue-14"],
                kind="paper",
                verification="not_checked",
            ),
        ],
        emails=[
            EmailDraft(
                id="e1",
                to=["jonas.becker@example.org"],
                subject="SSE reconnect (#14) due Fri 18 Dec",
                body="Hi Jonas, ...",
                fact_ids=["gitlab-issue-14"],
            )
        ],
        removed=[
            RemovedItem(item_id="a6", text="Room 1/B201 is booked", reason="No source for: room")
        ],
        issues=[
            IssueDraft(
                id="i1",
                title="Fix SSE reconnect",
                description="Open action item.",
                fact_ids=["gitlab-issue-14"],
            )
        ],
    )


class RunGraphs:
    """Stands in for Fuseki: one graph per run, or a broken connection."""

    def __init__(self, broken: bool = False) -> None:
        self.graphs: dict[str, Graph] = {}
        self.broken = broken

    def add(self, run_id: str, *findings: Finding) -> None:
        graph = self.graphs.setdefault(run_id, Graph())
        for finding in findings:
            graph += finding_to_graph(finding, run_id)

    async def run_graph(self, run_id: str) -> Graph:
        if self.broken:
            raise KgStoreError("Fuseki is not reachable at http://fuseki:3030")
        return self.graphs.get(run_id, Graph())


async def waiting_run(store: MemoryRunStore, group: str = "vsr-demo") -> str:
    run = await store.create("Prepare Thursday's group meeting", group)
    await store.save_draft(run.id, checked_draft(run.id), checked_draft(run.id))
    await store.set_status(run.id, "awaiting_approval")
    return run.id


async def test_why_lists_every_source_behind_a_line_with_the_checker_result() -> None:
    store, graphs = MemoryRunStore(), RunGraphs()
    run_id = await waiting_run(store)
    graphs.add(run_id, ISSUE_14, MINUTES)

    proofs = await item_provenance(store, graphs, run_id, "a1", group_slug="vsr-demo")

    assert [(p.fact_id, p.source_label, p.agent) for p in proofs] == [
        ("gitlab-issue-14", "GitLab #14", "project"),
        ("minutes-action-1", "Minutes 10 Dec", "meeting"),
    ]
    assert proofs[0].source_url == f"{GITLAB}/-/issues/14"
    assert (proofs[0].confidence, proofs[0].retrieved_at) == (1.0, MONDAY_MORNING)
    assert {p.verification for p in proofs} == {"verified"}


async def test_a_line_the_checker_did_not_confirm_shows_its_facts_as_not_checked() -> None:
    store, graphs = MemoryRunStore(), RunGraphs()
    run_id = await waiting_run(store)
    graphs.add(run_id, ISSUE_14)

    [proof] = await item_provenance(store, graphs, run_id, "a2", group_slug="vsr-demo")

    assert proof.verification == "not_checked"


async def test_a_fact_flagged_as_suspicious_stays_suspicious_inside_a_verified_line() -> None:
    store, graphs = MemoryRunStore(), RunGraphs()
    run_id = await waiting_run(store)
    graphs.add(run_id, ISSUE_14, MINUTES)
    graphs.graphs[run_id].add((fact_iri("minutes-action-1"), VERIFICATION, Literal("suspicious")))

    proofs = await item_provenance(store, graphs, run_id, "a1", group_slug="vsr-demo")

    assert [p.verification for p in proofs] == ["verified", "suspicious"]


async def test_an_email_kept_by_the_checker_shows_verified_sources() -> None:
    store, graphs = MemoryRunStore(), RunGraphs()
    run_id = await waiting_run(store)
    graphs.add(run_id, ISSUE_14)

    [proof] = await item_provenance(store, graphs, run_id, "e1", group_slug="vsr-demo")

    assert (proof.fact_id, proof.verification) == ("gitlab-issue-14", "verified")


async def test_a_proposed_issue_shows_its_verified_sources() -> None:
    store, graphs = MemoryRunStore(), RunGraphs()
    run_id = await waiting_run(store)
    graphs.add(run_id, ISSUE_14)

    [proof] = await item_provenance(store, graphs, run_id, "i1", group_slug="vsr-demo")

    assert (proof.fact_id, proof.verification) == ("gitlab-issue-14", "verified")


async def test_a_removed_line_has_no_source_to_show() -> None:
    store, graphs = MemoryRunStore(), RunGraphs()
    run_id = await waiting_run(store)

    assert await item_provenance(store, graphs, run_id, "a6", group_slug="vsr-demo") == []


async def test_another_run_with_the_same_fact_does_not_leak_into_this_one() -> None:
    store, graphs = MemoryRunStore(), RunGraphs()
    run_id = await waiting_run(store)
    graphs.add(run_id, ISSUE_14)
    graphs.add("run-somebody-else", MINUTES)

    proofs = await item_provenance(store, graphs, run_id, "a1", group_slug="vsr-demo")

    assert [p.fact_id for p in proofs] == ["gitlab-issue-14"]


async def test_an_unknown_line_and_another_groups_run_are_not_found() -> None:
    store, graphs = MemoryRunStore(groups=("vsr-demo", "other-group")), RunGraphs()
    run_id = await waiting_run(store)
    other = await waiting_run(store, "other-group")

    with pytest.raises(RunError) as unknown:
        await item_provenance(store, graphs, run_id, "a9", group_slug="vsr-demo")
    with pytest.raises(RunError) as foreign:
        await item_provenance(store, graphs, other, "a1", group_slug="vsr-demo")

    assert (unknown.value.status, unknown.value.message) == (
        404,
        "There is no line a9 in this draft.",
    )
    assert (foreign.value.status, foreign.value.message) == (404, "There is no run with this id.")


async def test_a_missing_knowledge_graph_is_said_plainly() -> None:
    store = MemoryRunStore()
    run_id = await waiting_run(store)

    with pytest.raises(RunError) as down:
        await item_provenance(store, RunGraphs(broken=True), run_id, "a1", group_slug="vsr-demo")

    assert (down.value.status, down.value.message) == (
        503,
        "The knowledge graph is not reachable right now. Please try again in a minute.",
    )


async def test_the_graph_view_gets_facts_sources_and_their_links_while_the_run_works() -> None:
    store, graphs = MemoryRunStore(), RunGraphs()
    run = await store.create("Prepare Thursday's group meeting", "vsr-demo")
    graphs.add(run.id, ISSUE_14, MINUTES)

    elements = await run_graph_elements(store, graphs, run.id, group_slug="vsr-demo")

    assert [(n.id, n.kind) for n in elements.nodes] == [
        ("gitlab-issue-14", "fact"),
        ("minutes-action-1", "fact"),
        ("src-files.example.org", "source"),
        ("src-gitlab.example.org", "source"),
    ]
    assert elements.nodes[0].agent == "project"
    assert {(e.source, e.target) for e in elements.edges} == {
        ("gitlab-issue-14", "src-gitlab.example.org"),
        ("minutes-action-1", "src-files.example.org"),
    }


async def test_a_fact_chosen_in_the_graph_shows_its_source_while_the_run_still_works() -> None:
    store, graphs = MemoryRunStore(), RunGraphs()
    run = await store.create("Prepare Thursday's group meeting", "vsr-demo")
    graphs.add(run.id, ISSUE_14)

    proof = await fact_provenance(store, graphs, run.id, "gitlab-issue-14", group_slug="vsr-demo")

    assert (proof.fact_id, proof.source_url) == ("gitlab-issue-14", ISSUE_14.source_url)
    assert proof.agent == "project"


async def test_a_fact_the_run_never_stored_is_a_404_and_other_groups_see_nothing() -> None:
    store, graphs = MemoryRunStore(), RunGraphs()
    run = await store.create("Prepare Thursday's group meeting", "vsr-demo")
    graphs.add(run.id, ISSUE_14)

    with pytest.raises(RunError) as unknown:
        await fact_provenance(store, graphs, run.id, "gitlab-issue-99", group_slug="vsr-demo")
    with pytest.raises(RunError) as foreign:
        await fact_provenance(store, graphs, run.id, "gitlab-issue-14", group_slug="other-group")

    assert (unknown.value.status, unknown.value.message) == (
        404,
        "There is no fact gitlab-issue-99 in this run.",
    )
    assert foreign.value.status == 404
