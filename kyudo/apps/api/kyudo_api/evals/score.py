# Owner: M05 Khushal · Phase 3
# Status: stub
"""Golden evaluation scorer."""

from dataclasses import dataclass
from typing import Any

from kyudo_api.contracts import Draft


@dataclass(frozen=True)
class Score:
    """How well one draft matches its golden scenario."""

    found: int
    missed: int
    unsourced: int
    precision: float
    recall: float


def score(expected: dict[str, Any], draft: Draft) -> Score:
    """Compare a draft with a golden scenario."""
    raise NotImplementedError("score: M05 Khushal, Phase 3")


def summarise(scores: list[Score]) -> dict[str, float]:
    """Average scores for the results table."""
    raise NotImplementedError("summarise: M05 Khushal, Phase 3")
