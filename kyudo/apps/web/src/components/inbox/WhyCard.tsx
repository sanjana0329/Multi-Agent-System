// Owner: M01 Shiv
/**
 * "Why is this here?" in the draft's margin, as on the board: a small card beside the chosen line
 * with the chain from the source to the line (the last dot filled), how sure Kyudo is and a link
 * to the shared memory. The source names open every source in full in the Why panel.
 */
import Link from "next/link";
import { type JSX, useId } from "react";
import type { Why } from "@/components/inbox/draftModel";
import { ConfidenceMeter } from "@/components/ui/ConfidenceMeter";

export interface WhyCardProps {
  /** The line's footnote number, when it has one. */
  n: string | null;
  why: Why;
  runId: string;
  /** Opens every source in full in the Why panel. */
  onOpenSources: () => void;
}

const LINK = "min-h-11 text-[0.84375rem] font-medium text-ink underline decoration-1 underline-offset-[3px]";

export function WhyCard({ n, why, runId, onOpenSources }: WhyCardProps): JSX.Element {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="grid grid-cols-[1.5rem_minmax(0,1fr)] rounded-xl border border-line bg-card py-4 pr-4 pl-3 text-[0.84375rem] leading-[1.38] text-muted shadow-card"
    >
      <span aria-hidden="true" className="pt-px text-[0.8125rem] font-semibold text-ink">
        {n}
      </span>
      <div className="min-w-0">
        <h3 id={titleId} className="mb-2.5 font-heading text-[1.0625rem] font-semibold text-ink">
          Why is this here?
        </h3>
        <ol className="relative before:absolute before:top-2 before:bottom-2.5 before:left-1 before:w-px before:bg-ink/35">
          {why.steps.map((step) => (
            <li
              key={step.label}
              className="relative pl-5 text-graphite before:absolute before:top-1.5 before:left-0 before:size-[0.5625rem] before:rounded-full before:border-[1.5px] before:border-ink before:bg-canvas last:before:bg-ink [&+&]:mt-[0.5625rem]"
            >
              <span className="block text-[0.78125rem] text-muted">{step.label}</span>
              {step.label === "Source" ? (
                <button
                  type="button"
                  onClick={onOpenSources}
                  className="text-left text-ink underline decoration-ink/40 decoration-1 underline-offset-[3px] hover:decoration-ink"
                >
                  {step.text}
                </button>
              ) : (
                step.text
              )}
            </li>
          ))}
        </ol>
        <div className="mt-3.5">
          <ConfidenceMeter value={why.sure} label="How sure" />
        </div>
        <Link href={`/memory/${runId}`} className={`${LINK} mt-1 inline-flex items-center`}>
          See it in the shared memory
        </Link>
      </div>
    </section>
  );
}
