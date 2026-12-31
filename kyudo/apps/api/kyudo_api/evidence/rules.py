# Owner: M08 Shweta · Phase 2
"""Evidence Checker v1: no source, no statement."""

from collections.abc import Callable
from dataclasses import dataclass

from kyudo_api.contracts import AgendaItem, Draft, EmailDraft, IssueDraft, Provenance, RemovedItem

Lookup = Callable[[str], Provenance | None]


@dataclass(frozen=True)
class CheckedItem:
    """Check result for one agenda item, e-mail or GitLab issue."""

    item_id: str
    verification: str
    confidence: float


@dataclass(frozen=True)
class CheckedDraft:
    """The draft after checking, with a result per remaining item."""

    draft: Draft
    checked: list[CheckedItem]


def check_draft(draft: Draft, lookup: Lookup) -> CheckedDraft:
    """Remove every item whose facts do not all resolve to a source."""
    agenda, agenda_checked, agenda_removed = _split(draft.agenda, lookup)
    emails, email_checked, email_removed = _split(draft.emails, lookup)
    issues, issue_checked, issue_removed = _split(draft.issues, lookup)
    checked_draft = draft.model_copy(
        update={
            "agenda": agenda,
            "emails": emails,
            "issues": issues,
            "removed": [*draft.removed, *agenda_removed, *email_removed, *issue_removed],
        }
    )
    checked = [*agenda_checked, *email_checked, *issue_checked]
    return CheckedDraft(draft=checked_draft, checked=checked)


def _split[Item: (AgendaItem, EmailDraft, IssueDraft)](
    items: list[Item], lookup: Lookup
) -> tuple[list[Item], list[CheckedItem], list[RemovedItem]]:
    """Split items into the ones that keep their place (with results) and the removed ones."""
    kept: list[Item] = []
    checked: list[CheckedItem] = []
    removed: list[RemovedItem] = []
    for item in items:
        text, label = _text_and_label(item)
        result = _verify(item.id, label, item.fact_ids, lookup)
        if isinstance(result, str):
            removed.append(RemovedItem(item_id=item.id, text=text, reason=result))
        else:
            kept.append(item)
            checked.append(result)
    return kept, checked, removed


def _text_and_label(item: AgendaItem | EmailDraft | IssueDraft) -> tuple[str, str]:
    """What the item said, and how the reason names it: agenda text, e-mail or issue title."""
    if isinstance(item, EmailDraft):
        return item.subject, f'e-mail "{item.subject}"'
    if isinstance(item, IssueDraft):
        return item.title, f'GitLab issue "{item.title}"'
    return item.text, item.text


def _count_missing(missing: int, total: int) -> str:
    """Plain English count: '1 of 2 facts has no source', '1 of 1 fact has no source'."""
    facts = "fact" if total == 1 else "facts"
    verb = "has" if missing == 1 else "have"
    return f"{missing} of {total} {facts} {verb} no source"


def _verify(item_id: str, label: str, fact_ids: list[str], lookup: Lookup) -> CheckedItem | str:
    """Return the check result when every fact has a source, otherwise the reason for the user."""
    if not fact_ids:
        return f"No source for: {label}"
    proofs = [lookup(fact_id) for fact_id in fact_ids]
    sourced = [proof for proof in proofs if proof is not None and proof.source_url.strip()]
    missing = len(fact_ids) - len(sourced)
    if missing:
        return f"No source for: {label} ({_count_missing(missing, len(fact_ids))})"
    lowest = min(proof.confidence for proof in sourced)
    return CheckedItem(item_id=item_id, verification="verified", confidence=lowest)
