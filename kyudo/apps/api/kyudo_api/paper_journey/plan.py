# Owner: M07 Anisha · Phase 3
# Status: stub
"""Paper Journey: 8-week backward plan from a submission deadline."""

from dataclasses import dataclass
from datetime import date
from typing import Any


@dataclass(frozen=True)
class Milestone:
    """One step of the paper plan."""

    id: str
    title: str
    due: date


@dataclass(frozen=True)
class PaperPlan:
    """Milestones counted back from the deadline."""

    deadline: date
    milestones: list[Milestone]
    tight: bool
    note: str | None


def backward_plan(deadline: date, today: date, weeks: int = 8) -> PaperPlan:
    """Plan the milestones back from the deadline, compressed if time is short."""
    raise NotImplementedError("backward_plan: M07 Anisha, Phase 3")


def progress_status(plan: PaperPlan, done_ids: set[str], today: date) -> dict[str, Any]:
    """Say whether the paper is on track or behind, and what is next."""
    raise NotImplementedError("progress_status: M07 Anisha, Phase 3")
