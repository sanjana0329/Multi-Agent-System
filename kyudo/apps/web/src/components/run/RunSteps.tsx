"use client";
// Owner: M01 Shiv
/**
 * The five steps of a run as one bar: Plan, Collect facts, Draft, Check sources, Your approval.
 * Each step has its mark, its name and a short live note ("6 jobs", "3 of 5 agents done").
 * A line runs under the marks and fills up to the step the run is in (GSAP), and a step that
 * finishes gives a small pop. On phones the names get smaller and may take two lines.
 */
import { useGSAP } from "@gsap/react";
import clsx from "clsx";
import gsap from "gsap";
import { type JSX, useRef } from "react";
import { ProgressIcon } from "@/components/run/ProgressIcon";
import type { RunStep } from "@/components/run/trace";

gsap.registerPlugin(useGSAP);

/** True when the person asked for less motion; then lines jump instead of sliding. */
export function prefersLessMotion(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** How far the line under the marks reaches: to the step in progress, else to the last one done (0 to 1). */
export function reach(steps: RunStep[]): number {
  if (steps.length < 2) return 0;
  const active = steps.findIndex((step) => ["active", "yours", "stopped"].includes(step.state));
  const lastDone = steps.findLastIndex((step) => step.state === "done");
  return Math.max(active, lastDone, 0) / (steps.length - 1);
}

const TITLE: Record<RunStep["state"], string> = {
  done: "text-ink",
  active: "text-ink",
  yours: "text-coral-deep",
  next: "text-muted",
  stopped: "text-no-source",
};

export interface RunStepsProps {
  steps: RunStep[];
}

export function RunSteps({ steps }: RunStepsProps): JSX.Element {
  const scope = useRef<HTMLDivElement>(null);
  const filled = reach(steps);

  useGSAP(
    () => {
      gsap.to("[data-fill]", {
        scaleX: filled,
        duration: prefersLessMotion() ? 0 : 0.9,
        ease: "power3.out",
      });
    },
    { scope, dependencies: [filled] },
  );

  return (
    <div ref={scope}>
      <div className="relative rounded-lg border border-line bg-card px-1 pt-5 pb-4 shadow-card sm:px-2">
        <div aria-hidden="true" className="absolute top-[1.9rem] right-[10%] left-[10%] h-0.5 rounded-full bg-line">
          <div data-fill className="h-full origin-left scale-x-0 rounded-full bg-verified" />
        </div>
        <ol aria-label="Steps of this run" className="relative grid grid-cols-5">
          {steps.map((step) => (
            <li key={step.key} className="flex flex-col items-center px-1 text-center sm:px-2">
              <span
                key={step.state}
                className={clsx(
                  "grid size-6 place-items-center rounded-full bg-card ring-4 ring-card",
                  step.state === "done" && "ky-pop",
                )}
              >
                <ProgressIcon state={step.state} className="size-6" />
              </span>
              <span className={clsx("mt-2.5 text-sm leading-tight font-medium sm:text-base", TITLE[step.state])}>
                {step.title}
              </span>
              <span className="mt-1 min-h-5 text-[0.8125rem] leading-tight text-muted tabular-nums sm:text-sm">
                {step.note ?? ""}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
