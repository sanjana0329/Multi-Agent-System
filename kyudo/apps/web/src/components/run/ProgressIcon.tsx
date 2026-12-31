// Owner: M01 Shiv
/**
 * Where something is, drawn the same way everywhere: a tick in a filled circle once done, a
 * turning arc while Kyudo is busy, a coral ring with a breathing dot when it is your turn, a
 * dashed ring while it waits, an exclamation mark when it stopped. Decoration only: the word
 * next to it always says the same.
 */
import clsx from "clsx";
import type { JSX } from "react";
import type { StepState } from "@/components/run/trace";

export interface ProgressIconProps {
  state: StepState;
  className?: string;
}

export function ProgressIcon({ state, className }: ProgressIconProps): JSX.Element {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className={clsx("shrink-0", className)}>
      {state === "done" ? (
        <>
          <circle cx="10" cy="10" r="9" className="fill-verified" />
          <path
            d="m6.2 10.3 2.5 2.4 5.1-5.3"
            className="stroke-card"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : null}
      {state === "active" ? (
        <>
          <circle cx="10" cy="10" r="8" className="stroke-coral/25" strokeWidth="2" />
          <path d="M10 2a8 8 0 0 1 8 8" className="ky-spin stroke-coral" strokeWidth="2" strokeLinecap="round" />
        </>
      ) : null}
      {state === "yours" ? (
        <>
          <circle cx="10" cy="10" r="8" className="stroke-coral" strokeWidth="2" />
          <circle cx="10" cy="10" r="3.6" className="ky-breathe fill-coral" />
        </>
      ) : null}
      {state === "next" ? (
        <circle cx="10" cy="10" r="8" className="stroke-line-strong" strokeWidth="1.6" strokeDasharray="3 3" />
      ) : null}
      {state === "stopped" ? (
        <>
          <circle cx="10" cy="10" r="9" className="fill-no-source" />
          <path d="M10 5.6v5.2" className="stroke-card" strokeWidth="1.9" strokeLinecap="round" />
          <circle cx="10" cy="14" r="1.1" className="fill-card" />
        </>
      ) : null}
    </svg>
  );
}
