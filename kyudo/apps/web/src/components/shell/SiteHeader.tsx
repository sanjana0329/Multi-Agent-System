/** Top bar of the notebook: skip link, logo and name, main navigation, the moon and the account. */
import Link from "next/link";
import { type JSX, Suspense } from "react";
import { KyudoBot } from "@/components/brand/KyudoBot";
import { MainNav, NavLinks } from "./MainNav";
import { ThemeToggle } from "./ThemeToggle";
import { UserMenu } from "./UserMenu";

export function SiteHeader(): JSX.Element {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-canvas/92 backdrop-blur-md">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-4 focus:z-30 focus:rounded-sm focus:bg-ink focus:px-4 focus:py-2 focus:text-on-ink"
      >
        Skip to content
      </a>
      <div className="flex h-16 w-full items-center gap-5 px-5 sm:gap-11 sm:px-10">
        <Link
          href="/goal"
          aria-label="Kyudo, go to Goal"
          className="group inline-flex shrink-0 items-center gap-2.5 font-heading text-[1.375rem] leading-none font-semibold text-ink"
        >
          <KyudoBot size={29} className="transition-transform duration-300 ease-spring group-hover:-rotate-6" />
          Kyudo
        </Link>
        {/* The path is only known per request, so the marked nav streams in. */}
        <Suspense fallback={<NavLinks pathname={null} />}>
          <MainNav />
        </Suspense>
        <div className="ml-auto flex items-center gap-3.5">
          <ThemeToggle />
          {/* The menu knows the page only per request; a same-size placeholder keeps the bar still. */}
          <Suspense fallback={<div className="h-11 w-8" aria-hidden="true" />}>
            <UserMenu />
          </Suspense>
        </div>
      </div>
    </header>
  );
}
