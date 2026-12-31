"""Human approval and sending: the run waits for a person, then sends only what they approved.

`approval` pauses the graph with `interrupt()`; the runs API resumes it with
`Command(resume=[decisions])`. The node has no side effects before the pause, because
LangGraph runs it again from the top on resume. Only `send` talks to the mailer and to
GitLab, and it skips what an earlier attempt already did, so a retry never doubles anything.
"""

import logging
from typing import Any

from langgraph.runtime import Runtime
from langgraph.types import interrupt

from kyudo_api.contracts import Decision, Draft, EmailDraft, Finding, IssueDraft
from kyudo_api.graph.deps import EngineDeps, OutgoingEmail
from kyudo_api.graph.events import count, report
from kyudo_api.graph.state import KyudoState

log = logging.getLogger("kyudo.graph")


async def approval(state: KyudoState, runtime: Runtime[EngineDeps]) -> dict[str, Any]:
    """Wait until a person decides on every agenda line, e-mail and GitLab issue."""
    draft = state.get("checked_draft")
    answer = interrupt({"draft": draft.model_dump(mode="json") if draft else None})
    return {"decision": [Decision.model_validate(item) for item in answer]}


async def send(state: KyudoState, runtime: Runtime[EngineDeps]) -> dict[str, Any]:
    """Send each approved e-mail and create each approved GitLab issue, nothing twice."""
    deps, run_id, draft = runtime.context, state["run_id"], state.get("checked_draft")
    decisions = {d.id: d for d in state.get("decision") or []}
    already = list(state.get("sent") or [])
    mailed, mail_errors = await _send_emails(deps, state, draft, decisions, set(already))
    created, issue_errors = await _create_issues(deps, run_id, draft, decisions, set(already))
    return {"sent": [*already, *mailed, *created], "errors": [*mail_errors, *issue_errors]}


async def _send_emails(
    deps: EngineDeps,
    state: KyudoState,
    draft: Draft | None,
    decisions: dict[str, Decision],
    already: set[str],
) -> tuple[list[str], list[str]]:
    """Send each approved e-mail (edited text if edited), only to allowed addresses."""
    run_id = state["run_id"]
    facts = {fact.id: fact for fact in state.get("findings") or []}
    sent: list[str] = []
    errors: list[str] = []
    for email in draft.emails if draft else []:
        decision = decisions.get(email.id)
        if decision is None or decision.decision == "reject" or email.id in already:
            continue
        outgoing = _as_approved(email, decision, deps.allowed_recipients)
        if outgoing is None:
            errors.append(f"E-mail {email.id} not sent: no recipient on the allow-list")
            continue
        try:
            await deps.mailer.send(OutgoingEmail(run_id, outgoing, _sources(outgoing, facts)))
        except Exception as error:
            log.warning("send_failed %s %s", email.id, type(error).__name__)
            errors.append(f"E-mail {email.id} not sent: {type(error).__name__}")
            continue
        sent.append(email.id)
    if sent or errors:
        message = f"Communication sent {count(len(sent), 'approved e-mail')}"
        await report(deps, run_id, "communication", "done", message, len(sent))
    return sent, errors


async def _create_issues(
    deps: EngineDeps,
    run_id: str,
    draft: Draft | None,
    decisions: dict[str, Decision],
    already: set[str],
) -> tuple[list[str], list[str]]:
    """Create each approved issue in the GitLab demo project and link it in the run view."""
    created: list[str] = []
    prepared = 0
    errors: list[str] = []
    for issue in draft.issues if draft else []:
        decision = decisions.get(issue.id)
        if decision is None or decision.decision == "reject" or issue.id in already:
            continue
        approved = _issue_as_approved(issue, decision)
        try:
            result = await deps.issue_tracker.create(run_id, approved)
        except Exception as error:
            log.warning("issue_failed %s %s", issue.id, type(error).__name__)
            errors.append(f"Issue {issue.id} not created: {type(error).__name__}")
            continue
        if result is None:
            prepared += 1
            continue
        created.append(issue.id)
        message = f"Project created GitLab issue #{result.number}: {approved.title}"
        await report(deps, run_id, "project", "done", message, 1, link=result.url)
    if prepared:
        none = "none was" if prepared == 1 else "none were"
        message = (
            f"Project prepared {count(prepared, 'approved issue')} "
            f"(no GitLab demo project is set up, so {none} created)"
        )
        await report(deps, run_id, "project", "done", message, prepared)
    return created, errors


def _issue_as_approved(issue: IssueDraft, decision: Decision) -> IssueDraft:
    """The issue as approved: the edited description if the person changed it."""
    if decision.decision == "edit" and decision.text:
        return issue.model_copy(update={"description": decision.text})
    return issue


def _sources(email: EmailDraft, facts: dict[str, Finding]) -> list[Finding]:
    """The facts the e-mail rests on, in the order it cites them."""
    return [facts[fact_id] for fact_id in email.fact_ids if fact_id in facts]


def _as_approved(
    email: EmailDraft, decision: Decision, allowed: frozenset[str]
) -> EmailDraft | None:
    """The e-mail as approved: edited body if edited, recipients limited to the allow-list."""
    body = decision.text if decision.decision == "edit" and decision.text else email.body
    to = [address for address in email.to if address.lower() in allowed]
    return email.model_copy(update={"body": body, "to": to}) if to else None
