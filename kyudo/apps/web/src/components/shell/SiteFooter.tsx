/** Footer: what Kyudo is (a student project, an AI system) and the legal page. */
import Link from "next/link";
import type { JSX } from "react";

export function SiteFooter(): JSX.Element {
  return (
    <footer className="mt-auto border-t border-line">
      <div className="mx-auto flex w-full max-w-[80rem] flex-col gap-3 px-5 py-10 text-sm text-muted sm:flex-row sm:items-start sm:justify-between sm:gap-10 sm:px-10">
        <div className="max-w-2xl space-y-1.5">
          <p>
            Kyudo is a student project of the Planspiel Web Engineering at TU Chemnitz (WS 2026/27) by 9Bow Tech. It is
            not a commercial product, and all names in the demo are invented.
          </p>
          <p>Kyudo is an AI system. Every statement shows its source, and nothing is sent without your approval.</p>
        </div>
        <Link href="/about" className="link-draw inline-flex min-h-11 shrink-0 items-center text-ink sm:min-h-0">
          Legal notice and privacy
        </Link>
      </div>
    </footer>
  );
}
