"""Shared contracts: the typed shapes every Kyudo module speaks.

The TypeScript mirror lives in `apps/web/src/lib/contracts.ts`; keep both in step.
"""

from datetime import date
from typing import Any, Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, EmailStr, Field

FindingKind = Literal[
    "paper",
    "issue",
    "merge_request",
    "deadline",
    "event",
    "thesis_milestone",
    "action_item",
    "conference",
]
AgentName = Literal[
    "research",
    "project",
    "teaching",
    "student",
    "meeting",
    "communication",
    "paper_journey",
]

RunAgentName = AgentName | Literal["coordinator", "evidence"]
Role = Literal["professor", "phd", "student_assistant", "thesis_student"]
Verification = Literal["verified", "not_checked", "no_source", "suspicious"]
AgendaKind = Literal["update", "decision", "deadline", "paper", "action_item"]
RunStatus = Literal["waiting", "working", "done", "error"]
RunState = Literal["queued", "running", "awaiting_approval", "done", "failed"]
DecisionKind = Literal["approve", "edit", "reject"]
LlmEndpoint = Literal["saia", "vsr", "ollama", "fake"]


class Contract(BaseModel):
    """Base for all contracts: unknown fields are rejected, instances are immutable."""

    model_config = ConfigDict(extra="forbid", frozen=True)


class Person(Contract):
    """A member of the research group (fictional in all demo data)."""

    id: str = Field(description="Stable person id, 'P1' to 'P5' in the demo group.")
    display_name: str = Field(description="Name exactly as written in the group list.")
    role: Role = Field(description="Role in the group.")
    email: EmailStr = Field(description="Work e-mail; @example.org in demo data.")


class Finding(Contract):
    """One fact an agent found, always with the source it came from."""

    id: str = Field(description="Stable id, e.g. 'gitlab-issue-14'.")
    kind: FindingKind = Field(description="What sort of fact this is.")
    title: str = Field(description="Human headline, e.g. '#14 Fix SSE reconnect'.")
    summary: str = Field(description="One or two plain sentences of detail.")
    due: date | None = Field(default=None, description="Due date, if the fact has one.")
    people: list[str] = Field(default_factory=list, description="Person ids involved ('P1').")
    labels: list[str] = Field(default_factory=list, description="Labels or tags from the source.")
    source_url: str = Field(description="Link to the original (https).")
    source_label: str = Field(description="Short source name shown in chips, e.g. 'GitLab #14'.")
    agent: AgentName = Field(description="Agent that found the fact.")
    retrieved_at: AwareDatetime = Field(description="When the source was read (timezone-aware).")
    confidence: float = Field(ge=0, le=1, description="How sure we are, 0..1.")
    reason: str | None = Field(default=None, description="Why it matters, e.g. 'due Fri 18 Dec'.")
    raw: dict[str, Any] = Field(
        default_factory=dict,
        exclude=True,
        description="Original source payload; kept for debugging, never sent to clients.",
    )


class Provenance(Contract):
    """Where one fact came from and how far it has been checked (shown by "Why?")."""

    fact_id: str = Field(description="Id of the Finding this proves.")
    source_url: str = Field(description="Link to the original; empty means no source.")
    source_label: str = Field(description="Short source name, e.g. 'GitLab #14'.")
    agent: AgentName = Field(description="Agent that found the fact.")
    retrieved_at: AwareDatetime = Field(description="When the source was read.")
    confidence: float = Field(ge=0, le=1, description="How sure we are, 0..1.")
    verification: Verification = Field(description="Evidence Checker result.")


class PlanTask(Contract):
    """One job the Coordinator hands to an agent."""

    agent: AgentName = Field(description="Agent that does the job.")
    instruction: str = Field(description="Plain-language job, e.g. 'Open issues for the meeting'.")
    parameters: dict[str, Any] = Field(
        default_factory=dict, description="Typed knobs for the agent, e.g. {'days': 7}."
    )


class Plan(Contract):
    """The Coordinator's plan for one goal."""

    goal: str = Field(description="The goal exactly as the user typed it.")
    tasks: list[PlanTask] = Field(description="Jobs in the order they were planned.")
    created_at: AwareDatetime = Field(description="When the plan was made.")


class AgendaItem(Contract):
    """One line of the meeting agenda, backed by facts."""

    id: str = Field(description="Item id within the draft.")
    text: str = Field(description="What the agenda says, in plain words.")
    fact_ids: list[str] = Field(description="Findings that back this line; empty means unsourced.")
    owner: str | None = Field(default=None, description="Person id responsible, if any.")
    kind: AgendaKind = Field(description="Type of agenda line.")
    verification: Verification = Field(
        default="not_checked",
        description="Evidence Checker result ('verified' once every fact behind it has a source).",
    )


class EmailDraft(Contract):
    """An e-mail Kyudo proposes; never sent without approval."""

    id: str = Field(description="Draft id within the run.")
    to: list[EmailStr] = Field(description="Recipients.")
    subject: str = Field(description="Subject line.")
    body: str = Field(description="Plain-text body.")
    fact_ids: list[str] = Field(description="Findings the e-mail relies on.")


class IssueDraft(Contract):
    """A GitLab issue Kyudo proposes for the demo project; never created without approval."""

    id: str = Field(description="Draft id within the run, e.g. 'i1'.")
    title: str = Field(pattern=r"\S", max_length=255, description="Issue title.")
    description: str = Field(description="Issue text in Markdown, ending with its source.")
    due: date | None = Field(default=None, description="Due date for GitLab, if known.")
    fact_ids: list[str] = Field(description="Findings the issue relies on.")


class RemovedItem(Contract):
    """Something the Evidence Checker took out, and why."""

    item_id: str = Field(description="Id of the agenda item or e-mail removed.")
    text: str = Field(description="What it said.")
    reason: str = Field(description="Why it was removed, e.g. 'No source for: room booking'.")


class Draft(Contract):
    """Everything waiting for human approval at the end of a run."""

    run_id: str = Field(description="Run this draft belongs to.")
    agenda: list[AgendaItem] = Field(description="Agenda lines that passed the check.")
    emails: list[EmailDraft] = Field(description="E-mails waiting for approval.")
    removed: list[RemovedItem] = Field(description="What the Evidence Checker removed.")
    issues: list[IssueDraft] = Field(
        default_factory=list, description="GitLab issues waiting for approval."
    )


class RunEvent(Contract):
    """A progress update from one agent during a run (streamed to the run view)."""

    run_id: str = Field(description="Run this event belongs to.")
    agent: RunAgentName = Field(description="Agent reporting, incl. coordinator and evidence.")
    status: RunStatus = Field(description="Agent state after this event.")
    message: str = Field(description="Human status line, e.g. 'Research found 2 new papers'.")
    finding_count: int = Field(ge=0, description="Findings so far for this agent.")
    at: AwareDatetime = Field(description="When it happened.")
    link: str | None = Field(
        default=None, description="Where to see what was done, e.g. the created GitLab issue."
    )


class RunSummary(Contract):
    """One run in the "Recent runs" list."""

    id: str = Field(description="Run id.")
    goal: str = Field(description="The goal exactly as the user typed it.")
    status: RunState = Field(description="Where the run is in its life cycle.")
    created_at: AwareDatetime = Field(description="When the run was started.")


class Decision(Contract):
    """The human's decision on one agenda item or e-mail draft."""

    id: str = Field(description="Id of the agenda item or e-mail draft.")
    decision: DecisionKind = Field(description="Approve as is, approve edited text, or reject.")
    text: str | None = Field(default=None, description="New text when the decision is 'edit'.")


class RunDetail(Contract):
    """One run with the Coordinator's plan (None until the plan exists)."""

    run: RunSummary = Field(description="The run itself.")
    plan: Plan | None = Field(default=None, description="The plan, once the Coordinator made it.")


class GraphNode(Contract):
    """A node in the knowledge-graph view: a fact or the source it came from."""

    id: str = Field(description="Fact id, or 'src-<host>' for a source.")
    label: str = Field(description="Large label for the projector.")
    kind: Literal["fact", "source"] = Field(description="Fact or source node.")
    agent: AgentName | None = Field(default=None, description="Agent that found the fact.")


class GraphEdge(Contract):
    """An edge in the knowledge-graph view (a fact was derived from a source)."""

    id: str = Field(description="Edge id.")
    source: str = Field(description="Node id the edge starts at.")
    target: str = Field(description="Node id the edge points to.")
    label: str = Field(description="Relation, e.g. 'wasDerivedFrom'.")


class GraphElements(Contract):
    """Everything the knowledge-graph view draws for one run."""

    nodes: list[GraphNode] = Field(description="Fact and source nodes.")
    edges: list[GraphEdge] = Field(description="wasDerivedFrom edges.")


class LlmCallView(Contract):
    """One LLM call of a run, as the "behind the scenes" panel shows it (no real names)."""

    task: str = Field(description="What the call was for, e.g. 'Writing the agenda'.")
    agent: RunAgentName | None = Field(description="Agent that asked, if known.")
    endpoint: LlmEndpoint = Field(description="Server that answered (or was tried).")
    model: str = Field(description="Model id.")
    ok: bool = Field(description="True if a usable answer came back.")
    attempts: int = Field(ge=0, description="Tries, including retries.")
    latency_ms: int = Field(ge=0, description="Time until the answer, in milliseconds.")
    at: AwareDatetime = Field(description="When the call ended.")
    request_preview: str | None = Field(
        default=None, description="Start of the request as it left Kyudo, already pseudonymised."
    )


class LlmPanel(Contract):
    """The LLM calls of one run plus the limits they run under."""

    run_id: str = Field(description="Run id.")
    calls: list[LlmCallView] = Field(description="Calls, oldest first.")
    saia_used_last_minute: int = Field(ge=0, description="SAIA requests by Kyudo in 60 s.")
    saia_limit_per_minute: int = Field(ge=1, description="SAIA's limit per minute.")
    vsr_window: str | None = Field(
        default=None, description="VSR server hours like '21:30-23:30'; None if not set up."
    )
    vsr_open_now: bool = Field(description="True if Kyudo may use the VSR server right now.")


class CurrentUser(Contract):
    """The signed-in person, as the web app may show them (no ids, no password data)."""

    email: EmailStr = Field(description="Sign-in e-mail.")
    display_name: str = Field(description="Name as shown in the account menu.")
    group_name: str = Field(description="The research group the account belongs to.")


class DecisionResult(Contract):
    """What the human approved (and was sent) and what they rejected."""

    approved: list[str] = Field(description="Ids approved as is or after editing.")
    rejected: list[str] = Field(description="Ids rejected; nothing is sent for these.")
