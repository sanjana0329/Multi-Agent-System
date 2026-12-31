"""Evidence Checker step: no source, no statement (the rules live in kyudo_api.evidence.rules)."""

from typing import Any

from langgraph.runtime import Runtime

from kyudo_api.contracts import AgendaItem, Draft, Finding, Provenance
from kyudo_api.evidence.rules import CheckedDraft, check_draft
from kyudo_api.graph.deps import EngineDeps
from kyudo_api.graph.events import count, report
from kyudo_api.graph.state import KyudoState


async def evidence(state: KyudoState, runtime: Runtime[EngineDeps]) -> dict[str, Any]:
    """Check every agenda line and e-mail against the run's facts; remove what has no source."""
    deps, run_id = runtime.context, state["run_id"]
    draft = state.get("draft") or Draft(run_id=run_id, agenda=[], emails=[], removed=[])
    await report(
        deps,
        run_id,
        "evidence",
        "working",
        "Evidence Checker is checking every line against its source",
    )
    sources = {fact.id: fact for fact in state.get("findings", [])}
    result = check_draft(draft, lambda fact_id: _provenance(sources.get(fact_id)))
    removed = len(result.draft.removed) - len(draft.removed)
    if removed:
        message = f"Evidence Checker removed {count(removed, 'item')} without a source"
    else:
        message = "Evidence Checker found a source for every line"
    await report(deps, run_id, "evidence", "done", message, removed)
    return {
        "checked_draft": _with_verification(result),
        "confidence": {item.item_id: item.confidence for item in result.checked},
    }


def _provenance(fact: Finding | None) -> Provenance | None:
    """Where a fact came from, before the check (None if the run has no such fact)."""
    if fact is None:
        return None
    return Provenance(
        fact_id=fact.id,
        source_url=fact.source_url,
        source_label=fact.source_label,
        agent=fact.agent,
        retrieved_at=fact.retrieved_at,
        confidence=fact.confidence,
        verification="not_checked",
    )


def _with_verification(result: CheckedDraft) -> Draft:
    """The checked draft with each agenda line's result, so the inbox can show its badge."""
    verdict = {item.item_id: item.verification for item in result.checked}
    agenda = [
        AgendaItem.model_validate(
            {**item.model_dump(), "verification": verdict.get(item.id, "not_checked")}
        )
        for item in result.draft.agenda
    ]
    return result.draft.model_copy(update={"agenda": agenda})
