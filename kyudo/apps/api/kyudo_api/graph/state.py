"""What one run remembers between steps.

The graph checkpoints this state in Postgres after every step, so a run that waits for
approval survives restarts and continues exactly where it stopped.
"""

from operator import add
from typing import Annotated, NotRequired, TypedDict

from langgraph.checkpoint.serde.jsonplus import JsonPlusSerializer

from kyudo_api.contracts import (
    AgendaItem,
    Decision,
    Draft,
    EmailDraft,
    Finding,
    IssueDraft,
    Plan,
    PlanTask,
    RemovedItem,
)

# Every class the state holds. Checkpoints only ever turn back into these (and plain
# Python values); anything else in the database is refused instead of being loaded.
STATE_TYPES = (
    AgendaItem,
    Decision,
    Draft,
    EmailDraft,
    Finding,
    IssueDraft,
    Plan,
    PlanTask,
    RemovedItem,
)


def merge_findings(known: list[Finding], new: list[Finding]) -> list[Finding]:
    """Add the new findings; one with a known id replaces the old one, so nothing is doubled."""
    by_id = {finding.id: finding for finding in known}
    by_id.update({finding.id: finding for finding in new})
    return list(by_id.values())


class KyudoState(TypedDict):
    """One run: the goal, the plan, the facts, the draft and the human decision."""

    run_id: str
    goal: str
    group_id: str
    plan: NotRequired[Plan | None]
    findings: Annotated[list[Finding], merge_findings]
    draft: NotRequired[Draft | None]
    checked_draft: NotRequired[Draft | None]
    confidence: NotRequired[dict[str, float]]
    decision: NotRequired[list[Decision] | None]
    sent: NotRequired[list[str]]
    errors: Annotated[list[str], add]


class AgentJob(TypedDict):
    """What the Coordinator hands to one collecting agent."""

    run_id: str
    task: PlanTask


def checkpoint_serde() -> JsonPlusSerializer:
    """The checkpoint serializer that loads only Kyudo's own state types."""
    return JsonPlusSerializer(allowed_msgpack_modules=list(STATE_TYPES))
