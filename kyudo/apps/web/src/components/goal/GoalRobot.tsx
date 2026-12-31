"use client";
// Owner: M01 Shiv
/**
 * The Kyudo robot beside the goal box. In 3D where the browser can (three.js only loads then);
 * otherwise the flat logo robot on the same quiet coral rings. The large robot draws in 3D on wide
 * screens, the compact one above the heading on phones, so only one is ever drawn in 3D. It thinks
 * while a run starts. Decoration only: the composer itself says "Starting…".
 */
import dynamic from "next/dynamic";
import type { JSX } from "react";
import { KyudoBot } from "@/components/brand/KyudoBot";
import { useDraw3D } from "@/lib/hooks/useDraw3D";
import { useWideScreen } from "@/lib/hooks/useWideScreen";

const KyudoBot3D = dynamic(() => import("@/components/brand/KyudoBot3D").then((module) => module.KyudoBot3D), {
  ssr: false,
});

export interface GoalRobotProps {
  /** True while a run is starting. */
  thinking: boolean;
  /** The small robot above the heading on phones (the large one sits beside the goal box). */
  compact?: boolean;
}

export function GoalRobot({ thinking, compact = false }: GoalRobotProps): JSX.Element {
  const draw3D = useDraw3D();
  const wide = useWideScreen();
  const mood = thinking ? "thinking" : "idle";

  return (
    <div
      aria-hidden="true"
      className="relative grid aspect-square w-full grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] place-items-center"
    >
      {draw3D && wide !== compact ? (
        <KyudoBot3D mood={mood} />
      ) : compact ? (
        <KyudoBot size={68} mood={mood} />
      ) : (
        <>
          <span className="absolute size-[78%] rounded-full border border-coral/15" />
          <span className="absolute size-[58%] rounded-full border border-coral/25" />
          <KyudoBot size={220} mood={mood} className="relative" />
        </>
      )}
    </div>
  );
}
