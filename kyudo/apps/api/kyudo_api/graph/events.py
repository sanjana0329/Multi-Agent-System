"""Progress lines for the run view: human words, never internal ids."""

from kyudo_api.contracts import RunAgentName, RunEvent, RunStatus
from kyudo_api.graph.deps import EngineDeps

AGENT_LABELS: dict[RunAgentName, str] = {
    "coordinator": "Coordinator",
    "research": "Research",
    "project": "Project",
    "teaching": "Teaching",
    "student": "Student",
    "meeting": "Meeting",
    "communication": "Communication",
    "evidence": "Evidence Checker",
    "paper_journey": "Paper Journey",
}


def count(number: int, singular: str, plural: str | None = None) -> str:
    """'1 deadline', '2 deadlines', '1 open item', '3 thesis milestones'."""
    return f"{number} {singular if number == 1 else plural or singular + 's'}"


async def report(
    deps: EngineDeps,
    run_id: str,
    agent: RunAgentName,
    status: RunStatus,
    message: str,
    finding_count: int = 0,
    link: str | None = None,
) -> None:
    """Tell everyone watching the run what one agent is doing now (and where to see it)."""
    await deps.publish(
        RunEvent(
            run_id=run_id,
            agent=agent,
            status=status,
            message=message,
            finding_count=finding_count,
            at=deps.clock(),
            link=link,
        )
    )
