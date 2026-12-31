"""The TypeScript contracts mirror the Pydantic contracts field by field."""

import re
from pathlib import Path

import pytest
from pydantic import BaseModel

from kyudo_api import contracts

TS_CONTRACTS = Path(__file__).parents[2] / "web" / "src" / "lib" / "contracts.ts"
INTERFACE = re.compile(r"export interface (\w+) \{(.*?)\n\}", re.S)
FIELD = re.compile(r"^\s+(\w+)\??:", re.M)
MIRRORED = [
    "Person",
    "Finding",
    "Provenance",
    "PlanTask",
    "Plan",
    "AgendaItem",
    "EmailDraft",
    "RemovedItem",
    "Draft",
    "RunEvent",
    "RunSummary",
    "Decision",
    "RunDetail",
    "DecisionResult",
    "CurrentUser",
    "GraphNode",
    "GraphEdge",
    "GraphElements",
    "IssueDraft",
    "LlmCallView",
    "LlmPanel",
]


def ts_interfaces() -> dict[str, set[str]]:
    """Field names of every exported interface in contracts.ts."""
    text = TS_CONTRACTS.read_text(encoding="utf-8")
    return {name: set(FIELD.findall(body)) for name, body in INTERFACE.findall(text)}


@pytest.mark.parametrize("name", MIRRORED)
def test_ts_interface_has_the_same_fields_as_the_python_model(name: str) -> None:
    model: type[BaseModel] = getattr(contracts, name)
    api_fields = {f for f, info in model.model_fields.items() if not info.exclude}
    assert ts_interfaces()[name] == api_fields
