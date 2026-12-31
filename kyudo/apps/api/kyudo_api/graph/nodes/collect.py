"""The collecting agents (Research, Project, Teaching, Student): read one source, report, store.

One node function serves all four; the Coordinator's job says which agent it is. A failing
source never stops the run: the agent reports the problem and the others carry on.
"""

import logging
from typing import Any

from langgraph.runtime import Runtime

from kyudo_api.contracts import Finding, RunAgentName
from kyudo_api.graph.deps import EngineDeps, SourceNotReady
from kyudo_api.graph.events import AGENT_LABELS, count, report
from kyudo_api.graph.state import AgentJob

log = logging.getLogger("kyudo.graph")

WORKING: dict[str, str] = {
    "research": "Research is searching arXiv",
    "project": "Project is reading GitLab",
    "teaching": "Teaching is reading the course calendar",
    "student": "Student is checking thesis milestones",
    "meeting": "Meeting is reading the minutes of the last meeting",
}
SOURCE_NAMES: dict[str, str] = {
    "research": "arXiv",
    "project": "GitLab",
    "teaching": "the course calendar",
    "student": "the thesis milestones",
    "meeting": "the minutes",
}
FOUND: dict[str, tuple[str, str]] = {
    "research": ("new paper", "new papers"),
    "project": ("open item", "open items"),
    "teaching": ("deadline", "deadlines"),
    "student": ("thesis milestone", "thesis milestones"),
    "meeting": ("open action item", "open action items"),
}


async def collect(job: AgentJob, runtime: Runtime[EngineDeps]) -> dict[str, Any]:
    """Run one agent's job and add its findings to the run."""
    findings, problem = await gather(runtime.context, job)
    return {"findings": findings, "errors": [problem] if problem else []}


async def gather(deps: EngineDeps, job: AgentJob) -> tuple[list[Finding], str | None]:
    """Read the agent's source with progress lines; the findings and a problem, if any."""
    run_id, agent = job["run_id"], job["task"].agent
    label = AGENT_LABELS[agent]
    await report(deps, run_id, agent, "working", WORKING[agent])
    try:
        findings = await deps.sources.collect(agent, job["task"], deps.today())
    except SourceNotReady as reason:
        await report(deps, run_id, agent, "done", f"{label} skipped: {reason}")
        return [], None
    except Exception as error:
        log.warning("agent_failed %s %s", agent, type(error).__name__)
        message = f"{label} could not read {SOURCE_NAMES[agent]} – the other agents continue"
        await report(deps, run_id, agent, "error", message)
        return [], f"{label}: {type(error).__name__}"
    await _store(deps, run_id, agent, findings)
    # One line per kept fact, so the run view can fill the agent's window as it goes.
    for number, kept in enumerate(findings, start=1):
        line = f"Kept {kept.title} ({kept.source_label})"
        await report(deps, run_id, agent, "working", line, number)
    singular, plural = FOUND[agent]
    message = f"{label} found {count(len(findings), singular, plural)}"
    await report(deps, run_id, agent, "done", message, len(findings))
    return findings, None


async def _store(
    deps: EngineDeps, run_id: str, agent: RunAgentName, findings: list[Finding]
) -> None:
    """Keep the facts in the knowledge graph; if that fails the run still has them in memory."""
    try:
        await deps.store_findings(run_id, findings)
    except Exception as error:
        log.warning("store_failed %s %s", agent, type(error).__name__)
