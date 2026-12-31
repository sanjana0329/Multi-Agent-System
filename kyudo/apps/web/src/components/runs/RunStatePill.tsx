// Owner: M01 Shiv
/**
 * A run's state as a small pill: "Waiting for you" on the coral wash with a coral dot (the one
 * thing asking for the person), "Working" with a coral pulse, "Stopped" in wine, the rest on the
 * ink tint. The word carries the meaning; colour only repeats it.
 */
import type { JSX } from "react";
import type { RunPill } from "@/components/runs/runsModel";

const TONES: Record<RunPill["tone"], string> = {
  waiting: "bg-coral-tint text-graphite",
  working: "bg-coral-tint text-graphite",
  stopped: "bg-no-source-tint text-no-source",
  plain: "bg-tint text-ink",
};

export function RunStatePill({ pill }: { pill: RunPill }): JSX.Element {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-[9px] py-px text-[0.78125rem] whitespace-nowrap ${TONES[pill.tone]}`}
    >
      {pill.tone === "waiting" || pill.tone === "working" ? (
        <span
          aria-hidden="true"
          className={`size-1.5 rounded-full bg-coral ${pill.tone === "working" ? "motion-safe:animate-pulse" : ""}`}
        />
      ) : null}
      {pill.label}
    </span>
  );
}
