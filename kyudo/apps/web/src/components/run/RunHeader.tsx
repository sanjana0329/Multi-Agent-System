// Owner: M01 Shiv
/**
 * The band at the top of a run: when it started, the goal as the title, one serif-italic line on
 * what is happening now; on the right the five steps, the shared memory's count and its door.
 */
import Link from "next/link";
import type { JSX } from "react";
import type { NotebookStep } from "@/components/run/runModel";

export interface RunHeaderProps {
  started: string;
  goal: string;
  status: string;
  steps: NotebookStep[];
  facts: number;
  memoryHref: string;
}

export function RunHeader({ started, goal, status, steps, facts, memoryHref }: RunHeaderProps): JSX.Element {
  return (
    <header className="flex flex-col gap-5 border-b border-line px-5 pt-5 pb-5 sm:px-10 lg:min-h-[8.25rem] lg:flex-row lg:gap-6 lg:pb-0">
      <div className="min-w-0">
        <p className="text-sm text-muted">{started}</p>
        <h1 className="ky-display mt-1 text-[1.75rem] text-ink sm:text-[2.125rem]">{goal}</h1>
        <p
          role="status"
          aria-live="polite"
          className="ky-aside mt-1.5 min-h-6 text-[1.0625rem] leading-[1.4] text-muted"
        >
          {status}
        </p>
      </div>
      <div className="flex flex-col gap-4 lg:ml-auto lg:items-end lg:pt-1.5">
        <StepsBar steps={steps} />
        <div className="flex flex-wrap items-center gap-2.5 max-sm:hidden">
          <span className="inline-flex items-center gap-2 rounded-chip border border-line bg-card px-3.5 py-1.5 text-sm whitespace-nowrap text-graphite">
            <span aria-hidden="true" className="size-[7px] rounded-full bg-ink" />
            {memoryWords(facts)}
          </span>
          <Link
            href={memoryHref}
            className="press inline-flex min-h-9 items-center rounded-[9px] border border-line bg-card px-3.5 text-sm font-medium whitespace-nowrap text-ink hover:border-line-strong"
          >
            Open shared memory
          </Link>
        </div>
      </div>
    </header>
  );
}

/** "Shared memory: no facts yet", "Shared memory: 1 fact", "Shared memory: 12 facts". */
function memoryWords(facts: number): string {
  return `Shared memory: ${facts === 0 ? "no facts yet" : `${facts} ${facts === 1 ? "fact" : "facts"}`}`;
}

/** On a phone the count is the door to the shared memory, in a bar at the bottom of the run. */
export function MemoryBar({ facts, href }: { facts: number; href: string }): JSX.Element {
  return (
    <div className="sticky bottom-0 z-20 border-t border-line bg-canvas px-5 pt-3.5 pb-5 sm:hidden">
      <Link
        href={href}
        className="press flex min-h-12 items-center justify-center gap-2 rounded-full border border-line bg-card text-base text-graphite"
      >
        <span aria-hidden="true" className="size-[7px] rounded-full bg-ink" />
        {memoryWords(facts)}
      </Link>
    </div>
  );
}

const STEP_WORDS: Record<NotebookStep["state"], string> = {
  done: "done",
  live: "now",
  next: "next",
  stopped: "stopped",
};

/** Plan, Collect, Write, Check, Approve: ink with a tick once done, coral and breathing while live. */
export function StepsBar({ steps }: { steps: NotebookStep[] }): JSX.Element {
  return (
    <ol
      aria-label="Steps of this run"
      className="flex flex-wrap gap-x-3 gap-y-2 text-sm text-muted sm:gap-x-[1.375rem]"
    >
      {steps.map((step, index) => (
        <li
          key={step.title}
          aria-current={step.state === "live" ? "step" : undefined}
          className={[
            "flex items-center gap-2",
            step.state === "live" ? "font-medium text-ink" : "",
            step.state === "done" ? "text-graphite" : "",
            step.state === "stopped" ? "font-medium text-no-source" : "",
          ].join(" ")}
        >
          <StepMark index={index} state={step.state} />
          {/* On a phone only the step at work keeps its name, so the five fit on one row. */}
          <span className={step.state === "live" || step.state === "stopped" ? undefined : "max-sm:sr-only"}>
            {step.title}
          </span>
          <span className="sr-only">, {STEP_WORDS[step.state]}</span>
        </li>
      ))}
    </ol>
  );
}

function StepMark({ index, state }: { index: number; state: NotebookStep["state"] }): JSX.Element {
  if (state === "done") {
    return (
      <span aria-hidden="true" className="grid size-5 place-items-center rounded-full bg-ink text-on-ink">
        <svg viewBox="0 0 12 12" className="size-2.5">
          <path
            d="M2.5 6.3 5 8.6 9.6 3.6"
            className="fill-none stroke-current"
            strokeWidth={1.7}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className={[
        "grid size-5 place-items-center rounded-full border-[1.5px] text-[11px] font-semibold",
        state === "live" ? "ky-step-live border-coral text-coral" : "",
        state === "stopped" ? "border-no-source text-no-source" : "",
        state === "next" ? "border-line" : "",
      ].join(" ")}
    >
      {state === "stopped" ? "✕" : index + 1}
    </span>
  );
}
