// Owner: M01 Shiv
/** Any address Kyudo does not know: says so plainly and offers the two ways back. */
import Link from "next/link";
import type { JSX } from "react";
import { KyudoBot } from "@/components/brand/KyudoBot";

export default function NotFound(): JSX.Element {
  return (
    <main className="flex w-full flex-1 flex-col items-center justify-center gap-5 px-5 py-20 text-center">
      <KyudoBot size={72} mood="idle" />
      <h1 className="ky-display text-[2.125rem] text-ink">This page does not exist</h1>
      <p className="ky-aside max-w-md text-lg text-muted">
        The address may be mistyped, or the run it points to is gone.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-5">
        <Link
          href="/goal"
          className="press inline-flex min-h-12 items-center rounded-sm bg-ink px-[22px] text-base font-medium text-on-ink hover:bg-ink/90"
        >
          Start a new goal
        </Link>
        <Link href="/runs" className="link-draw inline-flex min-h-11 items-center text-base text-ink">
          See all runs
        </Link>
      </div>
    </main>
  );
}
