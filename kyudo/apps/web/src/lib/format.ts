/**
 * Dates, states and agent names for people: "Wed 16 Dec", "Mon 14 Dec, 09:30",
 * "due in 2 days", "Paper Journey" (always Europe/Berlin).
 */
import type { RunAgentName, RunState } from "@/lib/contracts";

const ZONE = "Europe/Berlin";

function parts(date: Date, timeZone: string, withTime: boolean): Record<string, string> {
  const format = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(withTime ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" } : {}),
  });
  return Object.fromEntries(format.formatToParts(date).map((p) => [p.type, p.value]));
}

/** A calendar date (YYYY-MM-DD) like "Wed 16 Dec". */
export function formatDay(isoDate: string): string {
  const p = parts(new Date(`${isoDate}T00:00:00Z`), "UTC", false);
  return `${p.weekday} ${p.day} ${p.month}`;
}

/** A timestamp like "Mon 14 Dec, 09:30" in Berlin time. */
export function formatDayTime(isoTimestamp: string): string {
  const p = parts(new Date(isoTimestamp), ZONE, true);
  return `${p.weekday} ${p.day} ${p.month}, ${p.hour}:${p.minute}`;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** A time of day in Berlin: "09:30", or "09:30:05" with seconds (for the steps of a run). */
export function formatTime(isoTimestamp: string, withSeconds = false): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: ZONE,
    hour: "2-digit",
    minute: "2-digit",
    ...(withSeconds ? { second: "2-digit" } : {}),
    hourCycle: "h23",
  }).format(new Date(isoTimestamp));
}

/** When a run started: "Started Mon 14 Dec at 09:12". */
export function formatStarted(isoTimestamp: string): string {
  const p = parts(new Date(isoTimestamp), ZONE, true);
  return `Started ${p.weekday} ${p.day} ${p.month} at ${p.hour}:${p.minute}`;
}

/** The Berlin calendar day of a moment, as YYYY-MM-DD. */
export function berlinDate(moment: Date): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(moment)
      .map((part) => [part.type, part.value]),
  );
  return `${p.year}-${p.month}-${p.day}`;
}

/** Berlin calendar days from `now` until a date (YYYY-MM-DD); negative when it has passed. */
export function daysUntil(isoDate: string, now: Date): number {
  return Math.round((Date.parse(isoDate) - Date.parse(berlinDate(now))) / DAY_MS);
}

/** How far away a due date (YYYY-MM-DD) is from `now`: "due today", "due in 2 days", "1 day overdue". */
export function formatDue(dueIsoDate: string, now: Date): string {
  const days = daysUntil(dueIsoDate, now);
  if (days === 0) return "due today";
  if (days === 1) return "due tomorrow";
  if (days > 1) return `due in ${days} days`;
  return `${-days} day${days < -1 ? "s" : ""} overdue`;
}

const AGENT_LABELS: Record<RunAgentName, string> = {
  research: "Research",
  project: "Project",
  teaching: "Teaching",
  student: "Student",
  meeting: "Meeting",
  communication: "Communication",
  paper_journey: "Paper Journey",
  coordinator: "Coordinator",
  evidence: "Evidence Checker",
};

function isKnownAgent(agent: string): agent is RunAgentName {
  return Object.hasOwn(AGENT_LABELS, agent);
}

/** An agent's name in plain words, never its internal id ("paper_journey" → "Paper Journey"). */
export function agentLabel(agent: RunAgentName | (string & {})): string {
  if (isKnownAgent(agent)) return AGENT_LABELS[agent];
  const words = agent.replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** What each agent reads, in the words the agents use when they report (graph/nodes/collect.py). */
const AGENT_READS: Partial<Record<RunAgentName, string>> = {
  coordinator: "your goal",
  research: "arXiv",
  project: "GitLab",
  teaching: "the course calendar",
  student: "the thesis milestones",
  meeting: "the minutes of the last meeting",
  communication: "the agenda",
  evidence: "every line and its source",
};

/** The source an agent reads ("arXiv"), or null for an agent Kyudo does not know. */
export function agentReads(agent: RunAgentName | (string & {})): string | null {
  return isKnownAgent(agent) ? (AGENT_READS[agent] ?? null) : null;
}

const wholeNumber = (value: unknown): number | null =>
  typeof value === "number" && Number.isInteger(value) && value > 0 ? value : null;

/**
 * A job's time window from its settings, in plain words: { days: 30 } → "the last 30 days",
 * { horizon_days: 7 } → "the next 7 days", { minutes: "2026-12-10" } → "the minutes of Thu 10 Dec".
 * Null when the settings name no window.
 */
export function jobWindow(parameters: Record<string, unknown>): string | null {
  const back = wholeNumber(parameters.days);
  if (back) return back === 1 ? "the last day" : `the last ${back} days`;
  const ahead = wholeNumber(parameters.horizon_days);
  if (ahead) return ahead === 1 ? "the next day" : `the next ${ahead} days`;
  const minutes = parameters.minutes;
  if (typeof minutes === "string" && /^\d{4}-\d{2}-\d{2}$/.test(minutes)) return `the minutes of ${formatDay(minutes)}`;
  return null;
}

/**
 * What an agent works with for its job, as one sentence: "Reads GitLab for the last 7 days.",
 * "Reads the minutes of Thu 10 Dec.", "Checks every line against its source." Null for an
 * agent Kyudo does not know.
 */
export function agentJob(agent: RunAgentName | (string & {}), parameters: Record<string, unknown>): string | null {
  if (agent === "evidence") return "Checks every line against its source.";
  const source = agentReads(agent);
  if (source === null) return null;
  const window = jobWindow(parameters);
  if (window?.startsWith("the minutes")) return `Reads ${window}.`;
  return window ? `Reads ${source} for ${window}.` : `Reads ${source}.`;
}

/** A duration like people say it: "3.1 s", "12 s", "1 min 4 s"; never "0 s". */
export function formatSeconds(milliseconds: number): string {
  const seconds = Math.max(0.1, milliseconds / 1000);
  if (seconds < 10) return `${Number(seconds.toFixed(1))} s`;
  const whole = Math.round(seconds);
  if (whole < 60) return `${whole} s`;
  return `${Math.floor(whole / 60)} min ${whole % 60} s`;
}

const RUN_STATE_LABELS: Record<RunState, string> = {
  queued: "Queued",
  running: "Agents at work",
  awaiting_approval: "Waiting for your approval",
  done: "Done",
  failed: "Stopped with an error",
};

/** A run's state in plain words. */
export function runStateLabel(state: RunState): string {
  return RUN_STATE_LABELS[state];
}
