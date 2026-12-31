"""The SHACL shape makes "No source, no statement" a rule the machine checks."""

from typing import get_args

import pytest
from pyshacl import validate
from rdflib import RDFS, Graph, URIRef

from kyudo_api.contracts import FindingKind
from kyudo_api.kg.vocab import FINDING_CLASSES, KY_TERMS, load_shapes

PREFIXES = """
@prefix ky:   <https://9bow-tech.de/kyudo#> .
@prefix prov: <http://www.w3.org/ns/prov#> .
@prefix xsd:  <http://www.w3.org/2001/XMLSchema#> .
"""

COMPLETE_FINDING = """
<urn:kyudo:fact:gitlab-issue-14> a ky:Issue ;
    prov:wasDerivedFrom <https://gitlab.example.org/vsr/kyudo/-/issues/14> ;
    prov:wasAttributedTo <urn:kyudo:agent:project> ;
    prov:generatedAtTime "2026-12-14T09:30:00+01:00"^^xsd:dateTime ;
    ky:confidence 0.9 .
"""


def conforms(turtle: str) -> bool:
    """Validate a Turtle snippet (prefixes added) against our shapes."""
    data = Graph().parse(data=PREFIXES + turtle, format="turtle")
    result, _report_graph, _report_text = validate(data, shacl_graph=load_shapes())
    return bool(result)


def test_complete_finding_passes() -> None:
    assert conforms(COMPLETE_FINDING)


def without(predicate: str) -> str:
    """The complete finding with every line that uses `predicate` dropped."""
    return "\n".join(line for line in COMPLETE_FINDING.splitlines() if predicate not in line)


def test_finding_without_source_fails() -> None:
    assert not conforms(without("prov:wasDerivedFrom"))


@pytest.mark.parametrize("predicate", ["prov:wasAttributedTo", "prov:generatedAtTime"])
def test_finding_without_agent_or_time_fails(predicate: str) -> None:
    assert not conforms(without(predicate))


@pytest.mark.parametrize("confidence", ["1.2", "-0.1", '"high"'])
def test_confidence_outside_zero_to_one_fails(confidence: str) -> None:
    assert not conforms(COMPLETE_FINDING.replace("0.9", confidence))


def test_retrieval_time_without_timezone_fails() -> None:
    assert not conforms(COMPLETE_FINDING.replace("09:30:00+01:00", "09:30:00"))


def test_every_finding_kind_has_a_class() -> None:
    assert set(FINDING_CLASSES) == set(get_args(FindingKind))


@pytest.mark.parametrize("finding_class", sorted(FINDING_CLASSES.values()))
def test_every_finding_class_needs_a_source(finding_class: URIRef) -> None:
    unsourced = without("prov:wasDerivedFrom").replace("a ky:Issue", f"a <{finding_class}>")
    assert not conforms(unsourced)


@pytest.mark.parametrize("term", KY_TERMS)
def test_every_ky_term_has_a_label_and_comment(term: URIRef) -> None:
    shapes = load_shapes()
    assert shapes.value(term, RDFS.label), f"{term} has no rdfs:label"
    assert shapes.value(term, RDFS.comment), f"{term} has no rdfs:comment"
