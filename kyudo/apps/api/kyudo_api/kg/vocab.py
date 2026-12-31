# Owner: M09 Tirth · Phase 1
"""Knowledge-graph vocabulary (ky: terms + the PROV-O terms we use) and the SHACL shape."""

from pathlib import Path

from rdflib import PROV, Graph, Namespace, URIRef

KY = Namespace("https://9bow-tech.de/kyudo#")

# Classes: one per kind of fact, plus the agenda line built from facts.
PAPER = KY.Paper
ISSUE = KY.Issue
MERGE_REQUEST = KY.MergeRequest
DEADLINE = KY.Deadline
EVENT = KY.Event
THESIS_MILESTONE = KY.ThesisMilestone
ACTION_ITEM = KY.ActionItem
CONFERENCE = KY.Conference
AGENDA_ITEM = KY.AgendaItem

# Our own properties: only for what PROV-O does not cover.
CONFIDENCE = KY.confidence
VERIFICATION = KY.verification
DUE_DATE = KY.dueDate
ABOUT = KY.about
REASON = KY.reason

# Every ky: term; each one has an rdfs:label and rdfs:comment in shapes.ttl.
KY_TERMS: tuple[URIRef, ...] = (
    PAPER,
    ISSUE,
    MERGE_REQUEST,
    DEADLINE,
    EVENT,
    THESIS_MILESTONE,
    ACTION_ITEM,
    CONFERENCE,
    AGENDA_ITEM,
    CONFIDENCE,
    VERIFICATION,
    DUE_DATE,
    ABOUT,
    REASON,
)

# PROV-O terms we use: source, agent and retrieval time of every fact.
WAS_DERIVED_FROM = PROV.wasDerivedFrom
WAS_ATTRIBUTED_TO = PROV.wasAttributedTo
GENERATED_AT_TIME = PROV.generatedAtTime

# Finding.kind -> class IRI
FINDING_CLASSES: dict[str, URIRef] = {
    "paper": PAPER,
    "issue": ISSUE,
    "merge_request": MERGE_REQUEST,
    "deadline": DEADLINE,
    "event": EVENT,
    "thesis_milestone": THESIS_MILESTONE,
    "action_item": ACTION_ITEM,
    "conference": CONFERENCE,
}

SHAPES_PATH: Path = Path(__file__).with_name("shapes.ttl")


def load_shapes() -> Graph:
    """Load the SHACL shapes for findings."""
    return Graph().parse(SHAPES_PATH, format="turtle")
