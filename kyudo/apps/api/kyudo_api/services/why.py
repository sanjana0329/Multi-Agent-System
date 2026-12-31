"""'Why?': where each line of a run's draft came from, read from that run's knowledge graph."""

from typing import Protocol

from rdflib import Graph

from kyudo_api.contracts import (
    AgendaItem,
    Draft,
    EmailDraft,
    GraphElements,
    IssueDraft,
    Provenance,
    Verification,
)
from kyudo_api.kg.export import graph_to_elements
from kyudo_api.kg.mapping import provenance_from_graph
from kyudo_api.kg.store import KgStoreError
from kyudo_api.services.runs import RunError, RunStore, run_detail, waiting_draft

GRAPH_DOWN = "The knowledge graph is not reachable right now. Please try again in a minute."

# A warning the checker put on a single fact outranks the result of the line it sits in.
FACT_WARNINGS: frozenset[Verification] = frozenset({"suspicious", "no_source"})


class RunGraphs(Protocol):
    """The part of the Fuseki store 'Why?' reads: the facts of one run."""

    async def run_graph(self, run_id: str) -> Graph:
        """All facts one run stored, with their provenance."""
        ...


async def item_provenance(
    store: RunStore, graphs: RunGraphs, run_id: str, item_id: str, *, group_slug: str
) -> list[Provenance]:
    """The sources behind one agenda line or e-mail, in the order the line cites them."""
    draft = await waiting_draft(store, run_id, group_slug=group_slug)
    item = _find_item(draft, item_id)
    if item is None:
        return []
    line_result = _line_result(item)
    graph = await _run_graph(graphs, run_id)
    proofs: list[Provenance] = []
    for fact_id in item.fact_ids:
        proof = provenance_from_graph(graph, fact_id)
        if proof is None:
            continue
        if proof.verification not in FACT_WARNINGS:
            proof = proof.model_copy(update={"verification": line_result})
        proofs.append(proof)
    return proofs


async def fact_provenance(
    store: RunStore, graphs: RunGraphs, run_id: str, fact_id: str, *, group_slug: str
) -> Provenance:
    """Where one fact of the run came from (a fact chosen in the graph, even mid-run)."""
    await run_detail(store, run_id, group_slug=group_slug)
    proof = provenance_from_graph(await _run_graph(graphs, run_id), fact_id)
    if proof is None:
        raise RunError(f"There is no fact {fact_id[:60]} in this run.", 404)
    return proof


async def run_graph_elements(
    store: RunStore, graphs: RunGraphs, run_id: str, *, group_slug: str
) -> GraphElements:
    """Facts and sources of one run for the knowledge-graph view (grows while the run works)."""
    await run_detail(store, run_id, group_slug=group_slug)
    graph = await _run_graph(graphs, run_id)
    return GraphElements.model_validate(graph_to_elements(graph))


def _find_item(draft: Draft, item_id: str) -> AgendaItem | EmailDraft | IssueDraft | None:
    """The line with this id; None if the Evidence Checker removed it (nothing to show)."""
    lines: list[AgendaItem | EmailDraft | IssueDraft] = [
        *draft.agenda,
        *draft.emails,
        *draft.issues,
    ]
    for item in lines:
        if item.id == item_id:
            return item
    if any(removed.item_id == item_id for removed in draft.removed):
        return None
    raise RunError(f"There is no line {item_id[:40]} in this draft.", 404)


def _line_result(item: AgendaItem | EmailDraft | IssueDraft) -> Verification:
    """The checker's result for the line; an e-mail or issue still in the draft passed it."""
    return item.verification if isinstance(item, AgendaItem) else "verified"


async def _run_graph(graphs: RunGraphs, run_id: str) -> Graph:
    """The run's graph, or a clear 503 when Fuseki does not answer."""
    try:
        return await graphs.run_graph(run_id)
    except KgStoreError as exc:
        raise RunError(GRAPH_DOWN, 503) from exc
