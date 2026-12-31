// Owner: M06 Savita · Phase 2
/**
 * The Coordinator's plan for the goal: one job per agent, each with the agent that does it and
 * what that agent reads for it ("Reads GitLab for the last 7 days."). A job's mark follows its
 * agent: a dashed ring while it waits, a turning arc while it works, a tick once it is done.
 * The jobs reveal one after another. Compact, it is only the list (inside the run's trace).
 */
import clsx from "clsx";
import type { JSX } from "react";
import { AgentIcon } from "@/components/brand/AgentIcon";
import { agentHue } from "@/components/brand/agentHue";
import { ProgressIcon } from "@/components/run/ProgressIcon";
import type { StepState } from "@/components/run/trace";
import type { Plan, RunEvent } from "@/lib/contracts";
import { agentJob, agentLabel, formatDayTime } from "@/lib/format";

type AgentStatus = RunEvent["status"];

/** Fixed reveal delays (Tailwind needs whole class names): one step per item, the rest together. */
const STAGGER = ["delay-0", "delay-75", "delay-150", "delay-225", "delay-300", "delay-375", "delay-450", "delay-525"];

/**
 * Classes that let the item at `index` fade in a little after the one before it.
 * With reduced motion there is no transition, so everything is simply there.
 */
export function revealOneByOne(index: number): string {
  return `transition-[opacity,translate] duration-300 ease-ky starting:translate-y-1 starting:opacity-0 motion-reduce:transition-none ${STAGGER[index] ?? "delay-600"}`;
}

interface CheckLook {
  /** Read by screen readers after the job: the mark only repeats it. */
  word: string;
  icon: StepState;
}

const CHECK: Record<AgentStatus, CheckLook> = {
  waiting: { word: "not started", icon: "next" },
  working: { word: "in progress", icon: "active" },
  done: { word: "done", icon: "done" },
  error: { word: "stopped", icon: "stopped" },
};

export interface PlanSummaryProps {
  plan: Plan;
  /** Where each agent is right now, by agent name; agents not in here have not started. */
  progress?: Partial<Record<string, AgentStatus>>;
  /** Only the list of jobs, without its own heading (when the page already says what it is). */
  compact?: boolean;
}

export function PlanSummary({ plan, progress = {}, compact = false }: PlanSummaryProps): JSX.Element {
  const jobs = plan.tasks.length;

  const list = (
    <ol aria-label="The plan" className="divide-y divide-line overflow-hidden rounded-md border border-line bg-card">
      {plan.tasks.map((task, index) => {
        const check = CHECK[progress[task.agent] ?? "waiting"];
        const hue = agentHue(task.agent);
        const job = agentJob(task.agent, task.parameters);
        return (
          <li
            key={`${task.agent}-${index}`}
            className={`grid grid-cols-[2.25rem_minmax(0,1fr)_1.25rem] items-start gap-x-3.5 px-4 py-3.5 ${revealOneByOne(index)}`}
          >
            <span
              aria-hidden="true"
              className={clsx("grid size-9 place-items-center rounded-full", hue.soft, hue.text)}
            >
              <AgentIcon agent={task.agent} className="size-[1.1rem]" />
            </span>
            <div className="min-w-0">
              <p className="text-base text-ink">
                {task.instruction}
                <span className="sr-only">, {check.word}</span>
              </p>
              <p className="mt-0.5 text-sm text-muted">
                <span className="font-medium text-ink">{agentLabel(task.agent)}</span>
                {job ? <span>{` ${job.charAt(0).toLowerCase()}${job.slice(1)}`}</span> : null}
              </p>
            </div>
            <ProgressIcon state={check.icon} className="mt-0.5 size-5" />
          </li>
        );
      })}
    </ol>
  );

  if (compact) return list;
  return (
    <section aria-labelledby="plan-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="plan-heading" className="text-xl font-semibold text-ink">
          The plan
        </h2>
        <p className="text-sm text-muted">
          {jobs} {jobs === 1 ? "job" : "jobs"}, made{" "}
          <time dateTime={plan.created_at}>{formatDayTime(plan.created_at)}</time>
        </p>
      </div>
      <div className="mt-4">{list}</div>
    </section>
  );
}
