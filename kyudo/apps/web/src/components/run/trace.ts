// Owner: M01 Shiv
/**
 * The run's trace in plain data: which step the run is in, what each agent said, which facts
 * it found and where they came from, and which language-model calls it made. Pure functions
 * over the shared contracts, so the run page, its 3D stage and the tests read the same story.
 */
import type { GraphElements, LlmCallView, LlmPanel, Plan, RunAgentName, RunEvent, RunState } from "@/lib/contracts";

/** Agents whose count is not facts found: the Evidence Checker counts removed items, Communication drafted e-mails. */
const COUNT_IS_NOT_FINDINGS: ReadonlySet<string> = new Set<RunAgentName>(["coordinator", "evidence", "communication"]);

/** True for agents whose count means facts found. */
export function countsFindings(agent: string): boolean {
  return !COUNT_IS_NOT_FINDINGS.has(agent);
}

/** The newest event of each agent: its current state. */
export function latestByAgent(events: RunEvent[]): Map<string, RunEvent> {
  const latest = new Map<string, RunEvent>();
  for (const event of events) latest.set(event.agent, event);
  return latest;
}

/** What an agent said before its newest message, oldest first, without repeats. */
export function agentHistory(events: RunEvent[], agent: string): string[] {
  const said = events.filter((event) => event.agent === agent).map((event) => event.message);
  const earlier = said.slice(0, -1);
  return earlier.filter((message, index) => message !== earlier[index - 1] && message !== said.at(-1));
}

export interface TraceFact {
  id: string;
  label: string;
  /** Where the fact came from, e.g. "gitlab.example.org"; empty when it has no source. */
  source: string;
}

/** Each agent's facts in the shared memory, with the source each was derived from. */
export function factsByAgent(elements: GraphElements | null): Map<string, TraceFact[]> {
  const found = new Map<string, TraceFact[]>();
  if (!elements) return found;
  const sources = new Map(elements.nodes.filter((node) => node.kind === "source").map((node) => [node.id, node.label]));
  const sourceOf = new Map<string, string>();
  for (const edge of elements.edges) {
    const source = sources.get(edge.target);
    if (source !== undefined && !sourceOf.has(edge.source)) sourceOf.set(edge.source, source);
  }
  for (const node of elements.nodes) {
    if (node.kind !== "fact" || !node.agent) continue;
    const facts = found.get(node.agent) ?? [];
    facts.push({ id: node.id, label: node.label, source: sourceOf.get(node.id) ?? "" });
    found.set(node.agent, facts);
  }
  return found;
}

/** Each agent's calls to the language model, oldest first. */
export function callsByAgent(panel: LlmPanel | null): Map<string, LlmCallView[]> {
  const calls = new Map<string, LlmCallView[]>();
  for (const call of panel?.calls ?? []) {
    if (!call.agent) continue;
    calls.set(call.agent, [...(calls.get(call.agent) ?? []), call]);
  }
  return calls;
}

export type StepKey = "plan" | "collect" | "draft" | "check" | "approve";
/** done · active (Kyudo is busy) · yours (waiting for a person) · next · stopped. */
export type StepState = "done" | "active" | "yours" | "next" | "stopped";

export interface RunStep {
  key: StepKey;
  title: string;
  /** A short live note ("6 jobs", "3 of 5 agents done"); null when there is nothing to say. */
  note: string | null;
  state: StepState;
}

export interface StepsInput {
  /** Where the run is right now. */
  state: RunState;
  plan: Plan | null;
  /** The newest event of each agent. */
  latest: Map<string, RunEvent>;
}

const plural = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;

type StepLook = Pick<RunStep, "state" | "note">;

function planStep({ plan, latest, state }: StepsInput, final: boolean): StepLook {
  const coordinator = latest.get("coordinator")?.status;
  const jobs = plan ? plural(plan.tasks.length, "job", "jobs") : null;
  if (coordinator === "error") return { state: "stopped", note: "Could not plan" };
  if (plan || coordinator === "done" || final) return { state: "done", note: jobs };
  if (coordinator === "working" || state === "running") return { state: "active", note: "Making the plan" };
  return { state: "next", note: null };
}

function collectStep({ plan, latest }: StepsInput, final: boolean): StepLook {
  const planned = plan?.tasks.map((task) => task.agent) ?? [...latest.keys()];
  const collectors = [...new Set<string>(planned)].filter(countsFindings);
  const finished = collectors.filter((agent) => ["done", "error"].includes(latest.get(agent)?.status ?? ""));
  const started = collectors.filter((agent) => latest.has(agent));
  const facts = collectors.reduce(
    (sum, agent) => sum + (latest.get(agent)?.status === "done" ? (latest.get(agent)?.finding_count ?? 0) : 0),
    0,
  );
  const factNote = started.length > 0 ? plural(facts, "fact", "facts") : null;
  if (final || (collectors.length > 0 && finished.length === collectors.length))
    return { state: "done", note: factNote };
  if (started.length > 0) return { state: "active", note: `${finished.length} of ${collectors.length} agents done` };
  return { state: "next", note: null };
}

/** A step that one agent carries out (Communication drafts, the Evidence Checker checks). */
function agentStep(
  event: RunEvent | undefined,
  final: boolean,
  words: { working: string; done: (count: number) => string; error: string },
): StepLook {
  if (event?.status === "error") return { state: "stopped", note: words.error };
  if (event?.status === "done") return { state: "done", note: words.done(event.finding_count) };
  if (final) return { state: "done", note: null };
  if (event?.status === "working") return { state: "active", note: words.working };
  return { state: "next", note: null };
}

function approveStep(state: RunState): StepLook {
  if (state === "awaiting_approval") return { state: "yours", note: "Waiting for you" };
  if (state === "done") return { state: "done", note: "Approved" };
  return { state: "next", note: null };
}

/** The five steps of a run, Plan to Your approval, each with its state and a short live note. */
export function runSteps(input: StepsInput): RunStep[] {
  const final = input.state === "awaiting_approval" || input.state === "done";
  const steps: RunStep[] = [
    { key: "plan", title: "Plan", ...planStep(input, final) },
    { key: "collect", title: "Collect facts", ...collectStep(input, final) },
    {
      key: "draft",
      title: "Draft",
      ...agentStep(input.latest.get("communication"), final, {
        working: "Writing e-mails",
        done: (count) => plural(count, "e-mail", "e-mails"),
        error: "Could not draft",
      }),
    },
    {
      key: "check",
      title: "Check sources",
      ...agentStep(input.latest.get("evidence"), final, {
        working: "Checking every line",
        done: (count) => (count === 0 ? "Nothing taken out" : `${count} taken out`),
        error: "Could not check",
      }),
    },
    { key: "approve", title: "Your approval", ...approveStep(input.state) },
  ];
  if (input.state !== "failed") return steps;
  const stoppedAt = steps.findIndex((step) => ["active", "yours", "next"].includes(step.state));
  return steps.map((step, index) =>
    index === stoppedAt && step.state !== "stopped"
      ? { ...step, state: "stopped", note: "Stopped here" }
      : step.state === "active"
        ? { ...step, state: "next", note: null }
        : step,
  );
}

const RUN_MARK: Record<RunState, StepState> = {
  queued: "next",
  running: "active",
  awaiting_approval: "yours",
  done: "done",
  failed: "stopped",
};

/** The mark before a run's state: busy while it runs, your turn while it waits for you, a tick once done. */
export function runStateMark(state: RunState): StepState {
  return RUN_MARK[state];
}
