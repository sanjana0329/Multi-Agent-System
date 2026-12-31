"use client";
// Owner: M06 Savita · Phase 1
/**
 * Example goals as ruled serif lines under the composer, as on the board; picking one hands its
 * text back to it.
 */
import type { JSX } from "react";

export interface ExampleGoalsProps {
  /** Goals written exactly as a person would type them. */
  examples: string[];
  /** Called with the picked goal's text. */
  onPick: (goal: string) => void;
}

export function ExampleGoals(props: ExampleGoalsProps): JSX.Element {
  return (
    <div>
      <p className="ky-aside text-[0.9375rem] text-muted sm:text-[1.0625rem]">Or start from one of these</p>
      <ul aria-label="Example goals" className="mt-3.5 border-t border-line">
        {props.examples.map((example) => (
          <li key={example} className="border-b border-line">
            <button
              type="button"
              onClick={() => props.onPick(example)}
              className="flex min-h-[3.25rem] w-full items-center py-2 text-left font-heading text-[1.03125rem] leading-[1.3] text-graphite decoration-1 underline-offset-[5px] transition-colors hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink sm:text-[1.25rem]"
            >
              {example}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
