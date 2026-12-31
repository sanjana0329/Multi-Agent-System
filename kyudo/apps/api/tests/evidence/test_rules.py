"""Evidence Checker v1: no source, no statement."""

from collections.abc import Callable
from datetime import UTC, datetime

import pytest

from kyudo_api.contracts import (
    AgendaItem,
    Draft,
    EmailDraft,
    IssueDraft,
    Provenance,
    RemovedItem,
)
from kyudo_api.evidence.rules import CheckedItem, check_draft

RETRIEVED_AT = datetime(2026, 12, 14, 8, 30, tzinfo=UTC)


def _proof(fact_id: str, confidence: float = 0.9, source_url: str | None = None) -> Provenance:
    return Provenance(
        fact_id=fact_id,
        source_url=source_url
        if source_url is not None
        else f"https://gitlab.example.org/{fact_id}",
        source_label=fact_id,
        agent="project",
        retrieved_at=RETRIEVED_AT,
        confidence=confidence,
        verification="not_checked",
    )


def _lookup(*proofs: Provenance) -> Callable[[str], Provenance | None]:
    """A stand-in for the provenance store: knows exactly the given proofs."""
    by_id = {proof.fact_id: proof for proof in proofs}
    return by_id.get


SSE_DEADLINE = AgendaItem(
    id="a1",
    text="#14 Fix SSE reconnect is due Fri 18 Dec – Jonas Becker and Lena Schmidt",
    fact_ids=["gitlab-issue-14", "minutes-action-1"],
    owner="P2",
    kind="deadline",
)
ABSTRACT_DEADLINE = AgendaItem(
    id="a3",
    text="Anna Müller's thesis abstract is due Fri 18 Dec",
    fact_ids=["thesis-p3-abstract"],
    owner="P3",
    kind="deadline",
)
SSE_EMAIL = EmailDraft(
    id="e1",
    to=["jonas.becker@example.org", "lena.schmidt@example.org"],
    subject="Thursday's meeting: SSE reconnect (#14) due Fri 18 Dec",
    body="Hi Jonas, hi Lena,\n\n#14 Fix SSE reconnect is due Fri 18 Dec.\n\nThanks,\nClara",
    fact_ids=["gitlab-issue-14"],
)


ROOM_BOOKING = AgendaItem(
    id="a6", text="Room 1/B201 is booked for Thursday", fact_ids=[], owner=None, kind="update"
)


def _draft(agenda: list[AgendaItem], emails: list[EmailDraft]) -> Draft:
    return Draft(run_id="run-demo-001", agenda=agenda, emails=emails, removed=[])


def test_fully_sourced_draft_passes_unchanged() -> None:
    draft = _draft([SSE_DEADLINE, ABSTRACT_DEADLINE], [SSE_EMAIL])
    lookup = _lookup(
        _proof("gitlab-issue-14"), _proof("minutes-action-1"), _proof("thesis-p3-abstract")
    )

    result = check_draft(draft, lookup)

    assert result.draft == draft
    assert result.checked == [
        CheckedItem(item_id="a1", verification="verified", confidence=0.9),
        CheckedItem(item_id="a3", verification="verified", confidence=0.9),
        CheckedItem(item_id="e1", verification="verified", confidence=0.9),
    ]


def test_on_the_demo_draft_exactly_the_planted_item_is_removed() -> None:
    def line(item_id: str, text: str, fact_ids: list[str]) -> AgendaItem:
        return AgendaItem(id=item_id, text=text, fact_ids=fact_ids, kind="update")

    agenda = [
        SSE_DEADLINE,
        line("a2", "Agree the provenance badge wording (#17)", ["gitlab-issue-17", "gitlab-mr-24"]),
        line("a3", ABSTRACT_DEADLINE.text, ["thesis-p3-abstract", "minutes-action-2"]),
        line("a4", "2 new papers on provenance", ["arxiv-2611.00128", "arxiv-2610.37237"]),
        line(
            "a5",
            "Khushal Senghani proposes a new outline date",
            ["minutes-action-3", "thesis-p5-outline"],
        ),
        ROOM_BOOKING,
    ]
    draft = _draft(agenda, [SSE_EMAIL])
    every_fact = {fact_id for item in agenda for fact_id in item.fact_ids}
    lookup = _lookup(*(_proof(fact_id) for fact_id in every_fact))

    result = check_draft(draft, lookup)

    assert [removed.item_id for removed in result.draft.removed] == ["a6"]
    assert result.draft.agenda == agenda[:5]
    assert result.draft.emails == [SSE_EMAIL]


def test_planted_room_booking_without_facts_is_removed_with_its_reason() -> None:
    draft = _draft([SSE_DEADLINE, ROOM_BOOKING], [])
    lookup = _lookup(_proof("gitlab-issue-14"), _proof("minutes-action-1"))

    result = check_draft(draft, lookup)

    assert result.draft.agenda == [SSE_DEADLINE]
    assert result.draft.removed == [
        RemovedItem(
            item_id="a6",
            text="Room 1/B201 is booked for Thursday",
            reason="No source for: Room 1/B201 is booked for Thursday",
        )
    ]
    assert [checked.item_id for checked in result.checked] == ["a1"]


@pytest.mark.parametrize(
    ("sourced", "ending"),
    [
        (["gitlab-issue-14"], "(1 of 2 facts has no source)"),
        ([], "(2 of 2 facts have no source)"),
    ],
)
def test_reason_counts_the_missing_facts_in_plain_english(sourced: list[str], ending: str) -> None:
    lookup = _lookup(*(_proof(fact_id) for fact_id in sourced))

    result = check_draft(_draft([SSE_DEADLINE], []), lookup)

    assert result.draft.removed[0].reason == f"No source for: {SSE_DEADLINE.text} {ending}"


def test_emails_are_checked_the_same_way() -> None:
    abstract_email = EmailDraft(
        id="e2",
        to=["anna.mueller@example.org"],
        subject="Your abstract is due Fri 18 Dec",
        body="Hi Anna,\n\na reminder that your thesis abstract is due Fri 18 Dec.\n\nBest,\nClara",
        fact_ids=["thesis-p3-abstract"],
    )
    draft = _draft([], [SSE_EMAIL, abstract_email])
    lookup = _lookup(_proof("gitlab-issue-14", 0.8))

    result = check_draft(draft, lookup)

    assert result.draft.emails == [SSE_EMAIL]
    assert result.draft.removed == [
        RemovedItem(
            item_id="e2",
            text="Your abstract is due Fri 18 Dec",
            reason=(
                'No source for: e-mail "Your abstract is due Fri 18 Dec" '
                "(1 of 1 fact has no source)"
            ),
        )
    ]
    assert result.checked == [CheckedItem(item_id="e1", verification="verified", confidence=0.8)]


def test_issues_are_checked_the_same_way() -> None:
    sourced = IssueDraft(
        id="i1",
        title="Send the abstract draft to Clara Weber",
        description="Open action item from the meeting on Thu 10 Dec.",
        fact_ids=["minutes-action-2"],
    )
    unsourced = IssueDraft(
        id="i2", title="Book a bigger room", description="Nobody said this.", fact_ids=[]
    )
    draft = _draft([], []).model_copy(update={"issues": [sourced, unsourced]})

    result = check_draft(draft, _lookup(_proof("minutes-action-2", 0.9)))

    assert result.draft.issues == [sourced]
    assert result.draft.removed == [
        RemovedItem(
            item_id="i2",
            text="Book a bigger room",
            reason='No source for: GitLab issue "Book a bigger room"',
        )
    ]
    assert result.checked == [CheckedItem(item_id="i1", verification="verified", confidence=0.9)]


@pytest.mark.parametrize("empty_url", ["", "   "])
def test_provenance_with_an_empty_source_link_does_not_count(empty_url: str) -> None:
    draft = _draft([ABSTRACT_DEADLINE], [])
    lookup = _lookup(_proof("thesis-p3-abstract", source_url=empty_url))

    result = check_draft(draft, lookup)

    assert result.draft.agenda == []
    assert result.draft.removed[0].reason == (
        f"No source for: {ABSTRACT_DEADLINE.text} (1 of 1 fact has no source)"
    )


def test_confidence_is_the_lowest_of_the_item_facts() -> None:
    draft = _draft([SSE_DEADLINE], [])
    lookup = _lookup(_proof("gitlab-issue-14", 0.95), _proof("minutes-action-1", 0.6))

    result = check_draft(draft, lookup)

    assert result.checked == [CheckedItem(item_id="a1", verification="verified", confidence=0.6)]


def test_item_where_one_of_two_facts_is_missing_is_removed() -> None:
    draft = _draft([SSE_DEADLINE, ABSTRACT_DEADLINE], [])
    lookup = _lookup(_proof("gitlab-issue-14"), _proof("thesis-p3-abstract"))

    result = check_draft(draft, lookup)

    assert result.draft.agenda == [ABSTRACT_DEADLINE]
    assert result.draft.removed == [
        RemovedItem(
            item_id="a1",
            text=SSE_DEADLINE.text,
            reason=f"No source for: {SSE_DEADLINE.text} (1 of 2 facts has no source)",
        )
    ]
