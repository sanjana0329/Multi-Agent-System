"""Project agent, second step: propose GitLab issues for action items nobody tracks yet.

Deterministic, no LLM: an open action item from the minutes that made it onto the agenda
becomes an issue proposal when no open GitLab issue or merge request shares its words.
Nothing is created here; an issue appears in GitLab only after a person approves it.
"""

import logging
import re
from typing import Any

from langgraph.runtime import Runtime

from kyudo_api.contracts import Draft, Finding, IssueDraft
from kyudo_api.graph.deps import EngineDeps
from kyudo_api.graph.events import count, report
from kyudo_api.graph.state import KyudoState
from kyudo_api.util.format import format_day

log = logging.getLogger("kyudo.graph")

MAX_ISSUES = 3
# Two shared words ("SSE reconnect") mean the work is already tracked in GitLab.
SHARED_WORDS = 2
NO_CHECK = "Project could not check GitLab, so it proposes no issues"
WORD = re.compile(r"[a-zäöüß]{3,}")
COMMON = frozenset(
    {
        "the", "and", "for", "with", "before", "after", "from", "into", "onto", "about",
        "over", "this", "that", "next", "new", "draft", "add", "our", "its", "via",
    }
)  # fmt: skip


async def issues(state: KyudoState, runtime: Runtime[EngineDeps]) -> dict[str, Any]:
    """Propose an issue for each untracked action item on the agenda (at most three)."""
    deps, run_id, draft, plan = (
        runtime.context,
        state["run_id"],
        state.get("draft"),
        state.get("plan"),
    )
    if draft is None or plan is None or all(task.agent != "project" for task in plan.tasks):
        return {}
    candidates = _action_items_on_agenda(draft, state.get("findings") or [])
    if not candidates:
        return {}
    try:
        open_work = await deps.sources.open_work_titles()
    except Exception as error:  # a connector failure: propose nothing, the run goes on
        log.warning("open_work_failed %s", type(error).__name__)
        await report(deps, run_id, "project", "done", NO_CHECK)
        return {}
    untracked = [fact for fact in candidates if not _is_tracked(fact, open_work)]
    proposals = [_proposal(n, fact) for n, fact in enumerate(untracked[:MAX_ISSUES], start=1)]
    if not proposals:
        return {}
    message = (
        f"Project proposes {count(len(proposals), 'GitLab issue')} "
        "for action items nobody tracks yet"
    )
    await report(deps, run_id, "project", "done", message, len(proposals))
    return {"draft": draft.model_copy(update={"issues": proposals})}


def _action_items_on_agenda(draft: Draft, findings: list[Finding]) -> list[Finding]:
    """Action items the agenda cites, in agenda order, each once."""
    actions = {fact.id: fact for fact in findings if fact.kind == "action_item"}
    cited = [fact_id for item in draft.agenda for fact_id in item.fact_ids if fact_id in actions]
    return [actions[fact_id] for fact_id in dict.fromkeys(cited)]


def _owner_and_task(fact: Finding) -> tuple[str | None, str]:
    """'Anna Müller: send the abstract' -> ('Anna Müller', 'send the abstract')."""
    owner, separator, task = fact.title.partition(": ")
    return (owner, task) if separator else (None, fact.title)


def _words(text: str) -> set[str]:
    """The words that say what the work is about (no numbers, no filler words)."""
    return {word for word in WORD.findall(text.lower()) if word not in COMMON}


def _is_tracked(fact: Finding, open_work: list[str]) -> bool:
    """True when an open issue or merge request shares enough words with the task."""
    task = _words(_owner_and_task(fact)[1])
    needed = min(SHARED_WORDS, len(task))
    return needed > 0 and any(len(task & _words(title)) >= needed for title in open_work)


def _proposal(number: int, fact: Finding) -> IssueDraft:
    """The issue as it would appear in GitLab: task as title, owner, due date and source."""
    owner, task = _owner_and_task(fact)
    details = [f"- Owner: {owner}"] if owner else []
    if fact.due is not None:
        details.append(f"- Due: {format_day(fact.due)}")
    parts = [f"{fact.summary} Not tracked in GitLab yet."]
    if details:
        parts.append("\n".join(details))
    parts.append(f"Source: [{fact.source_label}]({fact.source_url})")
    return IssueDraft(
        id=f"i{number}",
        title=task[:1].upper() + task[1:],
        description="\n\n".join(parts),
        due=fact.due,
        fact_ids=[fact.id],
    )
