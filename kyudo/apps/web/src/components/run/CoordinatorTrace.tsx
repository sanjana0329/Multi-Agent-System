"use client";
// Owner: M01 Shiv
/**
 * How Kyudo planned the run, step by step, like the thinking of a deep-research view: the
 * Coordinator reads the goal, asks the language model for a plan, gives each agent one job
 * (with what that agent reads and for which time) and sends the jobs out at once. Steps that
 * have not happened yet wait quietly; the one in progress shows its dots.
 */
import clsx from "clsx";
import type { JSX, ReactNode } from "react";
import { KyudoBot } from "@/components/brand/KyudoBot";
import { PlanSummary } from "@/components/run/PlanSummary";
import { ProgressIcon } from "@/components/run/ProgressIcon";
import type { StepState } from "@/components/run/trace";
import type { LlmCallView, Plan, RunEvent } from "@/lib/contracts";
import { formatDayTime, formatSeconds } from "@/lib/format";

type AgentStatus = RunEvent["status"];

export interface CoordinatorTraceProps {
  goal: string;
  plan: Plan | null;
  /** The Coordinator's own state from its newest event; undefined before it reported. */
  coordinator: AgentStatus | undefined;
  /** Where each agent is right now, by agent name. */
  progress: Partial<Record<string, AgentStatus>>;
  /** The Coordinator's call to the language model, once it answered. */
  planCall: LlmCallView | null;
}

/** One step of the Coordinator's thinking: a mark on the rail, a title and what it did. */
function TraceStep(props: { state: StepState; title: string; children?: ReactNode }): JSX.Element {
  return (
    <li className="group relative grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-4 pb-7 last:pb-0">
      <span aria-hidden="true" className="absolute top-7 bottom-1 left-[0.6rem] w-px bg-line group-last:hidden" />
      <ProgressIcon state={props.state} className="relative mt-0.5 size-5" />
      <div className="min-w-0">
        <p className={clsx("text-base font-medium", props.state === "next" ? "text-muted" : "text-ink")}>
          {props.title}
          {props.state === "active" ? (
            <span aria-hidden="true" className="ky-dots ml-0.5 text-coral-deep">
              <span>.</span>
              <span>.</span>
              <span>.</span>
            </span>
          ) : null}
        </p>
        {props.children ? <div className="mt-2">{props.children}</div> : null}
      </div>
    </li>
  );
}

export function CoordinatorTrace(props: CoordinatorTraceProps): JSX.Element {
  const { plan, coordinator, progress, planCall } = props;
  const planned = plan !== null || coordinator === "done";
  const stopped = coordinator === "error";
  const thinking = !planned && !stopped;
  const agents = plan ? [...new Set(plan.tasks.map((task) => task.agent))] : [];
  const started = agents.filter((agent) => progress[agent] !== undefined && progress[agent] !== "waiting");

  const asked: StepState = stopped ? "stopped" : planned ? "done" : coordinator === "working" ? "active" : "next";
  const sent: StepState = !planned ? "next" : started.length > 0 ? "done" : "active";

  return (
    <section aria-labelledby="coordinator-heading">
      <div className="flex items-center gap-4">
        <span aria-hidden="true" className="grid size-14 shrink-0 place-items-center rounded-full bg-coral-tint">
          <KyudoBot size={34} mood={thinking ? "thinking" : "idle"} />
        </span>
        <div className="min-w-0">
          <h2 id="coordinator-heading" className="text-xl font-semibold text-ink">
            How Kyudo planned it
          </h2>
          <p className="text-base text-muted">The Coordinator reads your goal and gives each agent one job.</p>
        </div>
      </div>

      <ol className="mt-6 pl-1">
        <TraceStep state={coordinator === undefined && !planned ? "active" : "done"} title="Read your goal">
          <p className="ky-letter rounded-sm border border-line bg-card px-4 py-2.5 text-lg text-ink">{props.goal}</p>
        </TraceStep>

        <TraceStep
          state={asked}
          title={
            stopped
              ? "Could not make a plan"
              : planned
                ? "Asked the language model for a plan"
                : "Asking the language model for a plan"
          }
        >
          {planCall && planned ? (
            <p className="text-sm text-muted">
              It answered in {formatSeconds(planCall.latency_ms)}
              {planCall.attempts > 1 ? ` after ${planCall.attempts} tries` : ""}.
            </p>
          ) : null}
          {thinking ? <p className="text-sm text-muted">The Coordinator is still planning.</p> : null}
        </TraceStep>

        <TraceStep
          state={plan ? "done" : "next"}
          title={plan ? `Gave ${agents.length} agents one job each` : "Give each agent one job"}
        >
          {plan ? (
            <>
              <p className="mb-3 text-sm text-muted">
                Plan made <time dateTime={plan.created_at}>{formatDayTime(plan.created_at)}</time>.
              </p>
              <PlanSummary plan={plan} progress={progress} compact />
            </>
          ) : null}
        </TraceStep>

        <TraceStep state={sent} title={sent === "done" ? "Sent the jobs out at the same time" : "Send the jobs out"}>
          {sent === "done" ? (
            <p className="text-sm text-muted">
              {started.length} of {agents.length} agents started. Each one works on its own and keeps a link to every
              fact it finds.
            </p>
          ) : null}
        </TraceStep>
      </ol>
    </section>
  );
}
