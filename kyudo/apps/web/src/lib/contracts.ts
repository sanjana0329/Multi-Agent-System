/**
 * Shared contracts: the typed shapes every Kyudo screen speaks.
 * Mirror of `apps/api/kyudo_api/contracts.py` (a test keeps the fields in step).
 * Dates are ISO strings: `YYYY-MM-DD` for dates, timezone-aware ISO 8601 for timestamps.
 */

export type FindingKind =
  "paper" | "issue" | "merge_request" | "deadline" | "event" | "thesis_milestone" | "action_item" | "conference";

export type AgentName = "research" | "project" | "teaching" | "student" | "meeting" | "communication" | "paper_journey";

/** Agents that report progress in a run, including the Coordinator and the Evidence Checker. */
export type RunAgentName = AgentName | "coordinator" | "evidence";
export type Role = "professor" | "phd" | "student_assistant" | "thesis_student";
export type Verification = "verified" | "not_checked" | "no_source" | "suspicious";
export type AgendaKind = "update" | "decision" | "deadline" | "paper" | "action_item";
export type RunStatus = "waiting" | "working" | "done" | "error";
export type RunState = "queued" | "running" | "awaiting_approval" | "done" | "failed";
export type DecisionKind = "approve" | "edit" | "reject";

/** A member of the research group (fictional in all demo data). */
export interface Person {
  /** Stable person id, "P1" to "P5" in the demo group. */
  id: string;
  /** Name exactly as written in the group list. */
  display_name: string;
  /** Role in the group. */
  role: Role;
  /** Work e-mail; @example.org in demo data. */
  email: string;
}

/** One fact an agent found, always with the source it came from. */
export interface Finding {
  /** Stable id, e.g. "gitlab-issue-14". */
  id: string;
  /** What sort of fact this is. */
  kind: FindingKind;
  /** Human headline, e.g. "#14 Fix SSE reconnect". */
  title: string;
  /** One or two plain sentences of detail. */
  summary: string;
  /** Due date (YYYY-MM-DD), if the fact has one. */
  due: string | null;
  /** Person ids involved ("P1"). */
  people: string[];
  /** Labels or tags from the source. */
  labels: string[];
  /** Link to the original (https). */
  source_url: string;
  /** Short source name shown in chips, e.g. "GitLab #14". */
  source_label: string;
  /** Agent that found the fact. */
  agent: AgentName;
  /** When the source was read (ISO 8601 with offset). */
  retrieved_at: string;
  /** How sure we are, 0..1. */
  confidence: number;
  /** Why it matters, e.g. "due Fri 18 Dec". */
  reason: string | null;
}

/** Where one fact came from and how far it has been checked (shown by "Why?"). */
export interface Provenance {
  /** Id of the Finding this proves. */
  fact_id: string;
  /** Link to the original; empty means no source. */
  source_url: string;
  /** Short source name, e.g. "GitLab #14". */
  source_label: string;
  /** Agent that found the fact. */
  agent: AgentName;
  /** When the source was read (ISO 8601 with offset). */
  retrieved_at: string;
  /** How sure we are, 0..1. */
  confidence: number;
  /** Evidence Checker result. */
  verification: Verification;
}

/** One job the Coordinator hands to an agent. */
export interface PlanTask {
  /** Agent that does the job. */
  agent: AgentName;
  /** Plain-language job, e.g. "Open issues for the meeting". */
  instruction: string;
  /** Typed knobs for the agent, e.g. { days: 7 }. */
  parameters: Record<string, unknown>;
}

/** The Coordinator's plan for one goal. */
export interface Plan {
  /** The goal exactly as the user typed it. */
  goal: string;
  /** Jobs in the order they were planned. */
  tasks: PlanTask[];
  /** When the plan was made (ISO 8601 with offset). */
  created_at: string;
}

/** One line of the meeting agenda, backed by facts. */
export interface AgendaItem {
  /** Item id within the draft. */
  id: string;
  /** What the agenda says, in plain words. */
  text: string;
  /** Findings that back this line; empty means unsourced. */
  fact_ids: string[];
  /** Person id responsible, if any. */
  owner: string | null;
  /** Type of agenda line. */
  kind: AgendaKind;
  /** Evidence Checker result for this line ("verified" once every fact has a source). */
  verification: Verification;
}

/** An e-mail Kyudo proposes; never sent without approval. */
export interface EmailDraft {
  /** Draft id within the run. */
  id: string;
  /** Recipients. */
  to: string[];
  /** Subject line. */
  subject: string;
  /** Plain-text body. */
  body: string;
  /** Findings the e-mail relies on. */
  fact_ids: string[];
}

/** Something the Evidence Checker took out, and why. */
export interface RemovedItem {
  /** Id of the agenda item or e-mail removed. */
  item_id: string;
  /** What it said. */
  text: string;
  /** Why it was removed, e.g. "No source for: room booking". */
  reason: string;
}

/** A GitLab issue Kyudo proposes for the demo project; never created without approval. */
export interface IssueDraft {
  /** Draft id within the run, e.g. "i1". */
  id: string;
  /** Issue title. */
  title: string;
  /** Issue text in Markdown, ending with its source. */
  description: string;
  /** Due date for GitLab (YYYY-MM-DD), if known. */
  due?: string | null;
  /** Findings the issue relies on. */
  fact_ids: string[];
}

/** Everything waiting for human approval at the end of a run. */
export interface Draft {
  /** Run this draft belongs to. */
  run_id: string;
  /** Agenda lines that passed the check. */
  agenda: AgendaItem[];
  /** E-mails waiting for approval. */
  emails: EmailDraft[];
  /** What the Evidence Checker removed. */
  removed: RemovedItem[];
  /** GitLab issues waiting for approval. */
  issues: IssueDraft[];
}

/** A progress update from one agent during a run (streamed to the run view). */
export interface RunEvent {
  /** Run this event belongs to. */
  run_id: string;
  /** Agent reporting, incl. coordinator and evidence. */
  agent: RunAgentName;
  /** Agent state after this event. */
  status: RunStatus;
  /** Human status line, e.g. "Research found 2 new papers". */
  message: string;
  /** Findings so far for this agent. */
  finding_count: number;
  /** When it happened (ISO 8601 with offset). */
  at: string;
  /** Where to see what was done, e.g. the created GitLab issue. */
  link?: string | null;
}

/** One run in the "Recent runs" list. */
export interface RunSummary {
  /** Run id. */
  id: string;
  /** The goal exactly as the user typed it. */
  goal: string;
  /** Where the run is in its life cycle. */
  status: RunState;
  /** When the run was started (ISO 8601 with offset). */
  created_at: string;
}

/** The human's decision on one agenda item or e-mail draft. */
export interface Decision {
  /** Id of the agenda item or e-mail draft. */
  id: string;
  /** Approve as is, approve edited text, or reject. */
  decision: DecisionKind;
  /** New text when the decision is "edit". */
  text?: string | null;
}

/** A node in the knowledge-graph view: a fact or the source it came from. */
export interface GraphNode {
  /** Fact id or source id. */
  id: string;
  /** Large label for the projector. */
  label: string;
  /** Fact or source node. */
  kind: "fact" | "source";
  /** Agent that found the fact (fact nodes only; null for sources). */
  agent?: AgentName | null;
}

/** An edge in the knowledge-graph view (a fact was derived from a source). */
export interface GraphEdge {
  /** Edge id. */
  id: string;
  /** Node id the edge starts at. */
  source: string;
  /** Node id the edge points to. */
  target: string;
  /** Relation, e.g. "wasDerivedFrom". */
  label: string;
}

/** One run with the Coordinator's plan (null until the plan exists). */
export interface RunDetail {
  /** The run itself. */
  run: RunSummary;
  /** The plan, once the Coordinator made it. */
  plan: Plan | null;
}

/** The signed-in person, as the web app may show them. */
export interface CurrentUser {
  /** Sign-in e-mail. */
  email: string;
  /** Name as shown in the account menu. */
  display_name: string;
  /** The research group the account belongs to. */
  group_name: string;
}

/** What the human approved (and was sent) and what they rejected. */
export interface DecisionResult {
  /** Ids approved as is or after editing. */
  approved: string[];
  /** Ids rejected; nothing is sent for these. */
  rejected: string[];
}

/** Answer of the QR intake (web only; shape of POST /api/qr/items). */
export interface QrItemResult {
  /** Whether the item went onto the board. */
  accepted: boolean;
  /** Friendly reason when refused, shown as-is. */
  reason: string | null;
  /** Free slots left on the board. */
  remaining: number;
}

/** QR intake status for the projector poster (web only; shape of GET /api/qr/status). */
export interface QrStatus {
  /** Whether audience items are accepted right now. */
  open: boolean;
  /** Free places left on the board. */
  remaining: number;
}

/** Everything the knowledge-graph view draws for one run. */
export interface GraphElements {
  /** Fact and source nodes. */
  nodes: GraphNode[];
  /** wasDerivedFrom edges. */
  edges: GraphEdge[];
}

/** Server an LLM call went to. */
export type LlmEndpoint = "saia" | "vsr" | "ollama" | "fake";

/** One LLM call of a run, as the "behind the scenes" panel shows it (no real names). */
export interface LlmCallView {
  /** What the call was for, e.g. "Writing the agenda". */
  task: string;
  /** Agent that asked, if known. */
  agent: RunAgentName | null;
  /** Server that answered (or was tried). */
  endpoint: LlmEndpoint;
  /** Model id. */
  model: string;
  /** True if a usable answer came back. */
  ok: boolean;
  /** Tries, including retries. */
  attempts: number;
  /** Time until the answer, in milliseconds. */
  latency_ms: number;
  /** When the call ended (ISO 8601 with offset). */
  at: string;
  /** Start of the request as it left Kyudo, already pseudonymised. */
  request_preview?: string | null;
}

/** The LLM calls of one run plus the limits they run under. */
export interface LlmPanel {
  /** Run id. */
  run_id: string;
  /** Calls, oldest first. */
  calls: LlmCallView[];
  /** SAIA requests by Kyudo in the last 60 s. */
  saia_used_last_minute: number;
  /** SAIA's limit per minute. */
  saia_limit_per_minute: number;
  /** VSR server hours like "21:30-23:30"; null if not set up. */
  vsr_window?: string | null;
  /** True if Kyudo may use the VSR server right now. */
  vsr_open_now: boolean;
}
