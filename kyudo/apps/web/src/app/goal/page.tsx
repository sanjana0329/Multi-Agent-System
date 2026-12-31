"use client";
// Owner: M06 Savita · Phase 1 (the notebook goal page from the design board: M01 Shiv)
/**
 * /goal: the first screen on stage, as on the board. The question in large serif, one sentence on
 * what happens, the goal written on an ink rule with "Start the run" beside it, example goals as
 * ruled lines, the Kyudo robot in 3D at the top right (it looks at what you point at or type, and
 * thinks while the run starts), and the newest runs in the margin.
 * A client page because starting a run navigates to /run/<id>, so it names the browser tab itself.
 */
import { useRouter } from "next/navigation";
import { type JSX, useEffect, useState } from "react";
import { GoalComposer } from "@/components/goal/GoalComposer";
import { GoalRobot } from "@/components/goal/GoalRobot";
import { RecentRuns } from "@/components/goal/RecentRuns";
import { startRun } from "@/lib/api";

export default function GoalPage(): JSX.Element {
  const router = useRouter();
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    document.title = "Goal · Kyudo";
  }, []);

  /** Starts the run and opens its live view; a failure goes back to the composer to show. */
  async function startGoal(goal: string): Promise<void> {
    setStarting(true);
    try {
      const { id } = await startRun(goal);
      router.push(`/run/${encodeURIComponent(id)}`);
    } catch (failure: unknown) {
      setStarting(false);
      throw failure;
    }
  }

  return (
    <main className="grid w-full flex-1 grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_22.5rem]">
      <section className="relative px-5 pt-[1.125rem] pb-16 sm:px-10 sm:pt-10 lg:pt-14 lg:pr-16 lg:pl-[7.5rem]">
        <div className="pointer-events-none absolute top-3.5 right-2.5 hidden w-[21.875rem] lg:block">
          <GoalRobot thinking={starting} />
        </div>
        <div className="pointer-events-none -my-5 -ml-6 size-32 lg:hidden">
          <GoalRobot thinking={starting} compact />
        </div>
        <h1 className="ky-display relative mt-4 max-w-[15ch] text-[2.125rem] leading-[1.12] tracking-[-0.012em] text-ink sm:text-[3.5rem] lg:mt-[1.375rem]">
          What should Kyudo prepare for your group?
        </h1>
        <p className="relative mt-3.5 hidden max-w-[54ch] text-[1.0625rem] text-muted sm:block">
          Write one sentence. Kyudo plans the work, reads your group&apos;s sources and drafts the result. You approve
          before anything is sent.
        </p>
        <div className="relative mt-[1.625rem] sm:mt-[2.375rem]">
          <GoalComposer onSubmit={startGoal} />
        </div>
      </section>
      <aside
        aria-label="Recent runs"
        className="border-t border-line px-5 pt-8 pb-16 sm:px-10 lg:border-t-0 lg:border-l lg:border-ink/25 lg:pt-14 lg:pr-7 lg:pl-8"
      >
        <p className="ky-aside text-[1.0625rem] text-muted">Recent runs</p>
        <RecentRuns />
      </aside>
    </main>
  );
}
