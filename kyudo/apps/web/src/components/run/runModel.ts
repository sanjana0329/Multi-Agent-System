// Owner: M01 Shiv
/**
 * The run page as plain data, read from the run's live events in the order the engine sends
 * them: the Coordinator plans; the reading agents (Project, Research, Teaching, Student) read at
 * the same time and report every fact they keep; then Meeting reads the minutes and writes the
 * agenda, Communication writes the e-mails, Project may propose GitLab issues, and the Evidence
 * Checker checks every line. Pure functions, so the page, its animations and the tests agree.
 */
import type { Plan, RunAgentName, RunEvent, RunState } from "@/lib/contracts";
import { agentLabel } from "@/lib/format";

export type JobStatus = "waiting" | "working" | "done" | "error";
export type RunPhase = "plan" | "collect" | "write" | "check" | "ready" | "stopped";

/** One line in an agent's window: something it did, or a fact it kept (numbered as in the shared memory). */
export type LogLine =
  | { kind: "act"; at: string; text: string }
  | { kind: "fact"; at: string; number: number; title: string; source: string };

/** One reading agent: its lane on the rail and its window. */
export interface ReadingJob {
  agent: RunAgentName;
  status: JobStatus;
  /** When it started and finished reading (ISO); null until then. */
  start: string | null;
  end: string | null;
  log: LogLine[];
  /** Facts it kept. */
  facts: number;
  /** Its last word once done or stopped ("Research found 2 new papers"). */
  summary: string | null;
}

/** What follows the reading, one row each on the rail. */
export interface FollowUp {
  key: "meeting" | "communication" | "issues" | "evidence";
  agent: RunAgentName;
  status: JobStatus;
  text: string;
}

export interface RunModel {
  phase: RunPhase;
  coordinator: { status: JobStatus; message: string | null };
  jobs: ReadingJob[];
  then: FollowUp[];
  /** Facts in the shared memory so far. */
  facts: number;
  /** Lines the Evidence Checker took out. */
  removed: number;
  /** The time axis under the lanes: first start to last end (or the newest event while reading). */
  axis: { from: string; to: string } | null;
}

/** Agents that read a source at the same time, right after the plan. */
const READERS: readonly RunAgentName[] = ["research", "project", "teaching", "student"];
const KEPT = /^Kept (.+) \(([^()]+)\)$/;

const isReader = (agent: string): agent is RunAgentName => (READERS as readonly string[]).includes(agent);
const finished = (status: JobStatus): boolean => status === "done" || status === "error";
const plural = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;

interface Segment {
  events: RunEvent[];
  closed: boolean;
}

/** The run as the page shows it, from the events so far and the plan (if it exists yet). */
export function runModel(events: RunEvent[], plan: Plan | null): RunModel {
  const planned = plan?.tasks.map((task) => task.agent) ?? [];
  const readers = [...new Set([...planned.filter(isReader), ...events.map((e) => e.agent).filter(isReader)])];

  // Each reader's (and Meeting's) reading lasts until its first "done" or "error"; what comes later is follow-up work.
  const reading = new Map<string, Segment>();
  const later = new Map<string, RunEvent[]>();
  const numbers = new Map<RunEvent, number>();
  for (const event of events) {
    if (!isReader(event.agent) && event.agent !== "meeting") {
      later.set(event.agent, [...(later.get(event.agent) ?? []), event]);
      continue;
    }
    const segment = reading.get(event.agent) ?? { events: [], closed: false };
    if (segment.closed) {
      later.set(event.agent, [...(later.get(event.agent) ?? []), event]);
      continue;
    }
    segment.events.push(event);
    if (event.status === "working" && KEPT.test(event.message)) numbers.set(event, numbers.size + 1);
    if (event.status === "done" || event.status === "error") segment.closed = true;
    reading.set(event.agent, segment);
  }

  const jobs = readers.map((agent) => readingJob(agent, reading.get(agent)?.events ?? [], numbers));
  const meetingReading = reading.get("meeting")?.events ?? [];
  const meetingFacts = factsKept(meetingReading, numbers);

  const coordinatorEvent = later.get("coordinator")?.at(-1);
  const coordinator = { status: coordinatorEvent?.status ?? "waiting", message: coordinatorEvent?.message ?? null };
  const evidence = later.get("evidence") ?? [];
  const evidenceDone = evidence.findLast((e) => e.status === "done");

  const then: FollowUp[] = [
    meetingRow(meetingReading, later.get("meeting") ?? []),
    row("communication", "communication", later.get("communication") ?? [], "Waits for the agenda"),
  ];
  if (planned.includes("project") || (!plan && readers.includes("project"))) {
    const issues = row("issues", "project", later.get("project") ?? [], "Waits for the agenda");
    then.push(
      issues.status === "waiting" && evidence.length > 0
        ? { ...issues, status: "done", text: "Nothing new for GitLab" }
        : issues,
    );
  }
  then.push(row("evidence", "evidence", evidence, "Waits for the drafts"));

  const allRead = jobs.length > 0 ? jobs.every((job) => finished(job.status)) : meetingReading.length > 0;
  const phase: RunPhase =
    coordinator.status === "error"
      ? "stopped"
      : evidenceDone
        ? "ready"
        : evidence.length > 0
          ? "check"
          : allRead || meetingReading.length > 0
            ? "write"
            : jobs.some((job) => job.status !== "waiting")
              ? "collect"
              : "plan";

  return {
    phase,
    coordinator,
    jobs,
    then,
    facts: jobs.reduce((sum, job) => sum + job.facts, 0) + meetingFacts,
    removed: evidenceDone?.finding_count ?? 0,
    axis: timeAxis(jobs, events.at(-1)?.at ?? null),
  };
}

/** Facts kept in one reading: the numbered "Kept" lines, or the final count from an engine without them. */
function factsKept(segment: RunEvent[], numbers: Map<RunEvent, number>): number {
  const kept = segment.filter((event) => numbers.has(event)).length;
  const done = segment.find((event) => event.status === "done");
  return kept > 0 ? kept : (done?.finding_count ?? 0);
}

function readingJob(agent: RunAgentName, segment: RunEvent[], numbers: Map<RunEvent, number>): ReadingJob {
  const last = segment.at(-1);
  const status: JobStatus = last?.status ?? "waiting";
  const log: LogLine[] = [];
  for (const event of segment) {
    const number = numbers.get(event);
    const kept = KEPT.exec(event.message);
    if (number !== undefined && kept) log.push({ kind: "fact", at: event.at, number, title: kept[1], source: kept[2] });
    else if (!finished(event.status)) log.push({ kind: "act", at: event.at, text: event.message });
  }
  return {
    agent,
    status,
    start: segment[0]?.at ?? null,
    end: last && finished(last.status) ? last.at : null,
    log,
    facts: status === "error" ? 0 : factsKept(segment, numbers),
    summary: last && finished(last.status) ? last.message : null,
  };
}

/** A follow-up row: its newest words (never a "Kept" line), or what it waits for. */
function row(key: FollowUp["key"], agent: RunAgentName, events: RunEvent[], waits: string): FollowUp {
  const last = events.at(-1);
  if (!last) return { key, agent, status: "waiting", text: waits };
  const said = events.findLast((event) => !KEPT.test(event.message)) ?? last;
  return { key, agent, status: last.status, text: said.message };
}

/** Meeting reads the minutes, then writes the agenda: it is working until the agenda is written. */
function meetingRow(readingEvents: RunEvent[], writing: RunEvent[]): FollowUp {
  const all = [...readingEvents, ...writing];
  const base = row("meeting", "meeting", all, "Waits for the facts");
  const onlyRead = writing.length === 0 && base.status === "done";
  return onlyRead ? { ...base, status: "working" } : base;
}

function timeAxis(jobs: ReadingJob[], newest: string | null): RunModel["axis"] {
  const starts = jobs.flatMap((job) => (job.start ? [job.start] : []));
  if (starts.length === 0) return null;
  const from = starts.reduce((a, b) => (Date.parse(b) < Date.parse(a) ? b : a));
  const ends = jobs.flatMap((job) => (job.end ? [job.end] : job.start && newest ? [newest] : []));
  const to = ends.reduce((a, b) => (Date.parse(b) > Date.parse(a) ? b : a), from);
  return { from, to };
}

/** Where a job's lane sits on the axis, as fractions of its width (0 to 1); null before it starts. */
export function laneSpan(job: ReadingJob, axis: { from: string; to: string }): { x: number; width: number } | null {
  if (!job.start) return null;
  const from = Date.parse(axis.from);
  const span = Date.parse(axis.to) - from;
  if (span <= 0) return { x: 0, width: 1 };
  const start = Date.parse(job.start);
  const end = Date.parse(job.end ?? axis.to);
  const x = (start - from) / span;
  return { x, width: Math.min(1 - x, Math.max(0.015, (end - start) / span)) };
}

/** One sentence on what is happening now, in the serif-italic line under the run's title. */
export function runStatusLine(model: RunModel, state: RunState): string {
  if (state === "done") return "Approved and sent.";
  if (state === "failed" || model.phase === "stopped") return model.coordinator.message ?? "This run stopped.";
  if (state === "awaiting_approval" || model.phase === "ready") {
    // Without the Evidence Checker's report there is nothing to say about the sources.
    if (model.phase !== "ready") return "Ready for you. Review the draft.";
    if (model.removed === 0) return "Ready for you. Every line has a source.";
    if (model.removed === 1) return "Ready for you. One line had no source and was taken out.";
    return `Ready for you. ${model.removed} lines had no source and were taken out.`;
  }
  if (model.phase === "check") return "The Evidence Checker is checking every line.";
  if (model.phase === "write") {
    const busy = model.then.find((followUp) => followUp.status === "working");
    if (busy) return `${busy.text.replace(/\.$/, "")}.`;
    return `All sources read. ${plural(model.facts, "fact is", "facts are")} in the shared memory.`;
  }
  if (model.phase === "collect") {
    const reading = model.jobs.filter((job) => job.status === "working");
    if (reading.length > 1) return `${reading.length} agents are reading at the same time.`;
    if (reading.length === 1) return `${agentLabel(reading[0].agent)} is still reading.`;
    return "The agents are starting.";
  }
  return "The Coordinator is planning the work.";
}

export interface NotebookStep {
  title: "Plan" | "Collect" | "Write" | "Check" | "Approve";
  state: "done" | "live" | "next" | "stopped";
}

const STEP_TITLES: NotebookStep["title"][] = ["Plan", "Collect", "Write", "Check", "Approve"];
const PHASE_STEP: Record<RunPhase, number> = { plan: 0, collect: 1, write: 2, check: 3, ready: 4, stopped: 0 };

/** The five steps under the title: done up to the step the run is in, that one live (or stopped). */
export function notebookSteps(model: RunModel, state: RunState): NotebookStep[] {
  let current = PHASE_STEP[model.phase];
  if (state === "awaiting_approval") current = 4;
  if (state === "done") current = STEP_TITLES.length;
  const stopped = state === "failed" || model.phase === "stopped";
  if (stopped && model.phase === "stopped") {
    // The Coordinator broke off: the step after the last one that was reached stops.
    current = model.jobs.some((job) => job.status !== "waiting") ? 1 : 0;
  }
  return STEP_TITLES.map((title, index) => ({
    title,
    state: index < current ? "done" : index === current ? (stopped ? "stopped" : "live") : "next",
  }));
}

/** Column spans on a six-column grid, so the windows fill two even rows (2 × 2 for four agents). */
export function windowSpans(count: number): number[] {
  if (count <= 0) return [];
  if (count === 1) return [6];
  if (count === 2 || count === 4) return Array<number>(count).fill(3);
  if (count === 5) return [2, 2, 2, 3, 3];
  return Array<number>(count).fill(2);
}

/** What an agent's card on a phone shows: what it does now (or its last word) and its newest fact. */
export interface JobGlance {
  now: string | null;
  fact: Extract<LogLine, { kind: "fact" }> | null;
}

/** An agent at a glance, read from its log; a stopped agent's reason keeps its own line. */
export function jobGlance(job: ReadingJob): JobGlance {
  const lastAct = job.log.findLast((line) => line.kind === "act");
  const fact = job.log.findLast((line): line is Extract<LogLine, { kind: "fact" }> => line.kind === "fact") ?? null;
  let now: string | null = null;
  if (job.status === "done") now = job.summary ?? lastAct?.text ?? null;
  if (job.status === "working") now = lastAct?.text ?? null;
  return { now, fact };
}
