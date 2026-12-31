"use client";

/** Main navigation; the current page carries aria-current and an ink underline on the bar's rule. */
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { JSX } from "react";

/** The four pages of the notebook; on a phone the account menu lists them, as the bar has no room. */
export const MAIN_PAGES: readonly { href: string; label: string; match: readonly string[] }[] = [
  { href: "/goal", label: "New goal", match: ["/goal"] },
  { href: "/runs", label: "Runs", match: ["/runs", "/run"] },
  { href: "/inbox", label: "Inbox", match: ["/inbox"] },
  { href: "/memory", label: "Shared memory", match: ["/memory"] },
];

/** Whether `pathname` is this page or one of its sub-pages ("/run/…" belongs to Runs). */
export function isCurrent(pathname: string, match: readonly string[]): boolean {
  return match.some((m) => pathname === m || pathname.startsWith(`${m}/`));
}

/** The links themselves; `pathname` null means "not known yet" (while prerendering). */
export function NavLinks({ pathname }: { pathname: string | null }): JSX.Element {
  return (
    // Shown from tablet width up, as on the board; the underline stays inside the bar (bottom-0).
    <nav aria-label="Main" className="flex h-full min-w-0 items-stretch gap-7 max-sm:hidden">
      {MAIN_PAGES.map((item) => {
        const current = pathname !== null && isCurrent(pathname, item.match);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={current ? "page" : undefined}
            className={[
              "nav-link relative flex shrink-0 items-center text-[0.9375rem] whitespace-nowrap",
              "after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full after:transition-colors",
              current ? "font-medium text-ink after:bg-ink" : "text-muted after:bg-transparent hover:text-ink",
            ].join(" ")}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function MainNav(): JSX.Element {
  return <NavLinks pathname={usePathname()} />;
}
