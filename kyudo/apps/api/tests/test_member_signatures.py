"""Every member module keeps the public signature the team agreed on.

If this fails, a function was renamed or its parameters changed: other code calls it,
so change it back (or ask Shiv to change the agreement).
"""

import importlib
import inspect
from collections.abc import Callable
from typing import Any

import pytest

# module -> {qualified name: (parameter names, return annotation name)}
SIGNATURES: dict[str, dict[str, tuple[list[str], str]]] = {
    "kyudo_api.connectors.gitlab_client": {
        "normalise_issue": (["raw", "project_url"], "Finding"),
        "normalise_merge_request": (["raw", "project_url"], "Finding"),
        "load_fixture": (["path"], "list"),
        "GitLabSource.fetch_open": (["self", "project"], "list"),
    },
    "kyudo_api.connectors.arxiv_client": {
        "build_query": (["keywords", "days"], "str"),
        "parse_feed": (["xml_text", "retrieved_at"], "list"),
        "ArxivClient.__init__": (["self", "get", "wait"], "None"),
        "ArxivClient.search": (["self", "keywords", "max_results", "days"], "list"),
    },
    "kyudo_api.connectors.ical_client": {
        "read_events": (["ics_text", "start", "end"], "list"),
        "events_to_findings": (["events", "agent", "source_url"], "list"),
    },
    "kyudo_api.services.qr_intake": {
        "validate_item": (["text"], "IntakeResult"),
        "QrIntake.__init__": (
            ["self", "enabled", "count_accepted", "record_accepted", "create_issue", "limit"],
            "None",
        ),
        "QrIntake.submit": (["self", "text"], "IntakeResult"),
    },
    "kyudo_api.llm.pseudonymise": {
        "Pseudonymiser.__init__": (["self", "people"], "None"),
        "Pseudonymiser.mask": (["self", "text"], "Masked"),
        "Pseudonymiser.unmask": (["self", "text", "mapping"], "str"),
    },
    "kyudo_api.kg.vocab": {"load_shapes": ([], "Graph")},
    "kyudo_api.agents.project_rules": {
        "select_for_meeting": (["findings", "today", "meeting_day", "limit"], "list"),
    },
    "kyudo_api.connectors.dblp_client": {
        "parse_publications": (["json_text", "retrieved_at"], "list"),
        "parse_venues": (["json_text"], "list"),
        "DblpClient.__init__": (["self", "get", "wait"], "None"),
        "DblpClient.search_publications": (["self", "query", "max_results"], "list"),
        "DblpClient.search_venues": (["self", "query"], "list"),
    },
    "kyudo_api.agents.deadlines": {
        "course_deadlines": (["course", "events", "today", "horizon_days"], "list"),
        "thesis_deadlines": (["theses", "today", "horizon_days"], "list"),
    },
    "kyudo_api.evidence.rules": {"check_draft": (["draft", "lookup"], "CheckedDraft")},
    "kyudo_api.kg.mapping": {
        "fact_iri": (["fact_id"], "URIRef"),
        "finding_to_graph": (["finding", "run_id"], "Graph"),
        "provenance_from_graph": (["graph", "fact_id"], "Optional"),
    },
    "kyudo_api.paper_journey.conferences": {
        "load_conferences": (["path"], "list"),
        "filter_by_topic": (["conferences", "keywords"], "list"),
    },
    "kyudo_api.evals.score": {
        "score": (["expected", "draft"], "Score"),
        "summarise": (["scores"], "dict"),
    },
    "kyudo_api.paper_journey.plan": {
        "backward_plan": (["deadline", "today", "weeks"], "PaperPlan"),
        "progress_status": (["plan", "done_ids", "today"], "dict"),
    },
    "kyudo_api.evidence.injection": {"looks_like_instruction": (["text"], "Optional")},
    "kyudo_api.kg.export": {"graph_to_elements": (["graph"], "dict")},
}

CASES = [(m, name, sig) for m, names in SIGNATURES.items() for name, sig in names.items()]


def resolve(module: str, qualified: str) -> Callable[..., Any]:
    """Find a function or method by its dotted name inside a module."""
    obj: Any = importlib.import_module(module)
    for part in qualified.split("."):
        obj = getattr(obj, part)
    return obj  # type: ignore[no-any-return]


def type_name(annotation: Any) -> str:
    """Readable name of a return annotation ('list', 'Finding', 'Optional', 'None')."""
    if annotation is None or annotation is type(None):
        return "None"
    if getattr(annotation, "__args__", None) and type(None) in annotation.__args__:
        return "Optional"
    origin = getattr(annotation, "__origin__", None)
    return getattr(origin or annotation, "__name__", str(annotation))


@pytest.mark.parametrize(
    ("module", "name", "expected"), CASES, ids=[f"{m}:{n}" for m, n, _ in CASES]
)
def test_member_signature_is_unchanged(
    module: str, name: str, expected: tuple[list[str], str]
) -> None:
    func = resolve(module, name)
    signature = inspect.signature(func, eval_str=True)
    assert list(signature.parameters) == expected[0]
    assert type_name(signature.return_annotation) == expected[1]


def test_vocabulary_namespace_and_qr_router_exist() -> None:
    vocab = importlib.import_module("kyudo_api.kg.vocab")
    qr = importlib.import_module("kyudo_api.routers.qr")
    assert str(vocab.KY) == "https://9bow-tech.de/kyudo#"
    assert qr.router.prefix == "/api/qr"
