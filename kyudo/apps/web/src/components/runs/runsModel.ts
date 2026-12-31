// Owner: M01 Shiv
/**
 * What the runs table says about each run: who worked on it, what it found, where it stands, and
 * the totals in the margin. Pure, so the page only fetches and draws.
 */
import type { AgentName, Draft, GraphElements, Plan, RunState, RunSummary } from "@/lib/contracts";
import { agentLabel, formatDay } from "@/lib/format";

/** What one run found, once its plan, memory and draft are read; null while unknown. */
export interface RunDigest {
  /** Every agent in the plan, in the plan's order; null before there is a plan. */
  agents: AgentName[] | null;
  facts: number | null;
  /** The agenda counts as one draft, plus each e-mail and GitLab issue. */
  drafts: number | null;
  /** Lines the Evidence Checker took out. */
  removed: number | null;
}

/** Agents that write from the facts instead of reading a source. */
const WRITERS: ReadonlySet<AgentName> = new Set(["communication"]);

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** Puts a run's plan, memory and draft together; each may be missing. */
export function digestOf(plan: Plan | null, graph: GraphElements | null, draft: Draft | null): RunDigest {
  return {
    agents: plan ? plan.tasks.map((task) => task.agent) : null,
    facts: graph ? graph.nodes.filter((node) => node.kind === "fact").length : null,
    drafts: draft ? (draft.agenda.length > 0 ? 1 : 0) + draft.emails.length + draft.issues.length : null,
    removed: draft ? draft.removed.length : null,
  };
}

/** "5 agents, 1 writer", "Research only", "Student, 1 writer". */
export function teamLine(agents: AgentName[] | null, status: RunState): string {
  if (!agents) return status === "failed" ? "Stopped before a plan was made" : "The Coordinator is planning";
  const readers = [...new Set(agents.filter((agent) => !WRITERS.has(agent)))];
  const writers = agents.filter((agent) => WRITERS.has(agent)).length;
  const who = readers.length === 1 ? agentLabel(readers[0]) : plural(readers.length, "agent");
  if (writers > 0) return `${who}, ${plural(writers, "writer")}`;
  return readers.length === 1 ? `${who} only` : who;
}

/** "12 facts, 6 drafts"; only the facts when there is no draft. */
export function foundLine(digest: RunDigest): string {
  if (digest.facts === null) return "Nothing yet";
  if (digest.facts === 0 && !digest.drafts) return "Nothing found";
  const facts = plural(digest.facts, "fact");
  return digest.drafts ? `${facts}, ${plural(digest.drafts, "draft")}` : facts;
}

export interface RunPill {
  label: string;
  /** waiting: coral dot on its wash · working: coral pulse · stopped: wine · plain: ink tint. */
  tone: "waiting" | "working" | "stopped" | "plain";
}

/** A run's state as the status pill says it. */
export function runPill(status: RunState): RunPill {
  if (status === "awaiting_approval") return { label: "Waiting for you", tone: "waiting" };
  if (status === "done") return { label: "Sent", tone: "plain" };
  if (status === "failed") return { label: "Stopped", tone: "stopped" };
  return { label: "Working", tone: "working" };
}

export interface RunFilter {
  key: "all" | "waiting" | "sent";
  label: string;
  keeps: (run: RunSummary) => boolean;
}

const FILTER_NAMES: Record<RunFilter["key"], string> = { all: "All", waiting: "Waiting for you", sent: "Sent" };

/** The tabs above the table, each with its count. */
export function runFilters(runs: RunSummary[]): RunFilter[] {
  const filters: Omit<RunFilter, "label">[] = [
    { key: "all", keeps: () => true },
    { key: "waiting", keeps: (run) => run.status === "awaiting_approval" },
    { key: "sent", keeps: (run) => run.status === "done" },
  ];
  return filters.map((filter) => ({
    ...filter,
    label: `${FILTER_NAMES[filter.key]} (${runs.filter(filter.keeps).length})`,
  }));
}

/** The margin's totals: facts found, lines taken out, and drafts of runs you already decided. */
export function monthTotals(
  runs: RunSummary[],
  digests: ReadonlyMap<string, RunDigest>,
): { facts: number; removed: number; decided: number } {
  let facts = 0;
  let removed = 0;
  let decided = 0;
  for (const run of runs) {
    const digest = digests.get(run.id);
    if (!digest) continue;
    facts += digest.facts ?? 0;
    removed += digest.removed ?? 0;
    if (run.status === "done") decided += digest.drafts ?? 0;
  }
  return { facts, removed, decided };
}

/** "Since Thu 10 Dec": the day of the oldest run, in Berlin. */
export function sinceLine(runs: RunSummary[]): string {
  if (runs.length === 0) return "No runs yet";
  const oldest = runs.reduce((a, b) => (new Date(a.created_at) < new Date(b.created_at) ? a : b));
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(new Date(oldest.created_at));
  return `Since ${formatDay(day)}`;
}
