"use client";
// Owner: M01 Shiv
/**
 * The run's live view beside its trace: the stage (in 3D on wide screens that can draw it, flat
 * everywhere else, three.js only loads for 3D), one line on what is happening right now, and
 * four counts that roll up as they grow (GSAP): facts found, sources read, lines taken out and
 * calls to the language model. Screen readers read the counts as plain numbers.
 */
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import dynamic from "next/dynamic";
import { type JSX, useRef } from "react";
import type { LiveStage3DProps } from "@/components/run/LiveStage3D";
import { LiveStageFlat } from "@/components/run/LiveStageFlat";
import { prefersLessMotion } from "@/components/run/RunSteps";
import { useDraw3D } from "@/lib/hooks/useDraw3D";
import { useWideScreen } from "@/lib/hooks/useWideScreen";

gsap.registerPlugin(useGSAP);

const LiveStage3D = dynamic(() => import("@/components/run/LiveStage3D").then((module) => module.LiveStage3D), {
  ssr: false,
});

export interface StageCounts {
  facts: number;
  sources: number;
  removed: number;
  calls: number;
}

export interface LiveStageProps extends LiveStage3DProps {
  counts: StageCounts;
  /** What is happening right now, in one line. */
  now: string;
}

const COUNTS: { key: keyof StageCounts; label: string }[] = [
  { key: "facts", label: "Facts found" },
  { key: "sources", label: "Sources" },
  { key: "removed", label: "Taken out" },
  { key: "calls", label: "Model calls" },
];

export function LiveStage({ counts, now, ...stage }: LiveStageProps): JSX.Element {
  const draw3D = useDraw3D();
  const wide = useWideScreen();
  const scope = useRef<HTMLElement>(null);
  const changed = COUNTS.map(({ key }) => counts[key]).join("-");

  // Each count rolls from what it shows to its new value.
  useGSAP(
    () => {
      for (const element of scope.current?.querySelectorAll<HTMLElement>("[data-count]") ?? []) {
        const target = Number(element.dataset.count);
        const shown = { value: Number(element.textContent) || 0 };
        if (shown.value === target) {
          element.textContent = String(target);
          continue;
        }
        gsap.to(shown, {
          value: target,
          duration: prefersLessMotion() ? 0 : 0.9,
          ease: "power2.out",
          onUpdate: () => {
            element.textContent = String(Math.round(shown.value));
          },
        });
      }
    },
    { scope, dependencies: [changed] },
  );

  return (
    <section
      ref={scope}
      aria-labelledby="stage-heading"
      className="overflow-hidden rounded-lg border border-line bg-card shadow-card"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 pt-4">
        <h2 id="stage-heading" className="text-lg font-semibold text-ink">
          Live view
        </h2>
        <p className="text-sm text-muted">{now}</p>
      </div>
      <div className="relative aspect-[4/3] w-full lg:aspect-square">
        {draw3D && wide ? <LiveStage3D {...stage} /> : <LiveStageFlat {...stage} />}
      </div>
      <dl className="grid grid-cols-4 divide-x divide-line border-t border-line">
        {COUNTS.map(({ key, label }) => (
          <div key={key} className="px-3 py-3.5 text-center">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="mt-0.5 text-2xl font-semibold text-ink tabular-nums">
              <span aria-hidden="true" data-count={counts[key]} />
              <span className="sr-only">{counts[key]}</span>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
