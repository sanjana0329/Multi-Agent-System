// Owner: M04 Khushi · Phase 3
/**
 * /arrows: the last screen of Pitch 3, as on the design board. Agents 8 and 9 are the two arrows
 * still in the quiver: a page of its own, no names yet, only the day they open.
 */
import type { Metadata } from "next";
import { connection } from "next/server";
import { type JSX, Suspense } from "react";
import { KyudoBot } from "@/components/brand/KyudoBot";
import { LockedAgentCard } from "@/components/teaser/LockedAgentCard";

export const metadata: Metadata = { title: "Next arrows" };

const FINAL_PITCH = "2027-02-04";

/** Both locked agents; without `today` they name the day they open but cannot say "today". */
function LockedArrows({ today }: { today?: Date }): JSX.Element {
  return (
    <div className="mt-10 grid gap-5 sm:mt-14 md:grid-cols-2 md:gap-7">
      <LockedAgentCard number="08" unlocksOn={FINAL_PITCH} today={today} />
      <LockedAgentCard number="09" unlocksOn={FINAL_PITCH} today={today} />
    </div>
  );
}

/** Waits for a real visit before reading the clock, so the count is never frozen at build time. */
async function LockedArrowsToday(): Promise<JSX.Element> {
  await connection();
  return <LockedArrows today={new Date()} />;
}

export default function ArrowsPage(): JSX.Element {
  return (
    <main data-bare-page className="w-full max-w-[90rem] px-5 py-10 sm:px-10 sm:py-14 lg:px-[7.5rem] lg:py-20">
      <p className="flex items-center gap-2.5 font-heading text-[1.375rem] leading-none font-semibold text-ink">
        <KyudoBot size={27} />
        Kyudo
      </p>
      <h1 className="mt-12 font-heading text-[2.5rem] leading-[1.05] font-semibold tracking-[-0.02em] text-ink sm:mt-[3.75rem] sm:text-[3.75rem]">
        Two arrows still in the quiver
      </h1>
      <p className="mt-4 max-w-[52ch] text-[1.1875rem] text-graphite">
        Kyudo works with seven agents today. Two more open at the final pitch.
      </p>
      <Suspense fallback={<LockedArrows />}>
        <LockedArrowsToday />
      </Suspense>
    </main>
  );
}
