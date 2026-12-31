"use client";

/** Account menu: who is signed in, their group, the data rules and sign-out. */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type JSX, useEffect, useId, useRef, useState } from "react";
import { signOut } from "@/lib/api";
import { useCurrentUser } from "@/lib/hooks/useCurrentUser";
import { redirectToSignIn } from "@/lib/session";
import { MAIN_PAGES, isCurrent } from "./MainNav";

const NOT_LOADED = "Your account could not be loaded. Reload the page to try again.";

/** "Demo professor" → "DP": the first letters of the first two words. */
function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join("");
}

export function UserMenu(): JSX.Element | null {
  const { user, status } = useCurrentUser();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const menuId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent) {
        if (event.key !== "Escape") return;
        setOpen(false);
        button.current?.focus();
        return;
      }
      const target = event.target as Node;
      if (!panel.current?.contains(target) && !button.current?.contains(target)) setOpen(false);
    };
    document.addEventListener("keydown", close);
    document.addEventListener("mousedown", close);
    return () => {
      document.removeEventListener("keydown", close);
      document.removeEventListener("mousedown", close);
    };
  }, [open]);

  /** Ends the session on the server, then goes to sign-in (even if the server was unreachable). */
  async function leave(): Promise<void> {
    setLeaving(true);
    try {
      await signOut();
    } catch {
      // The cookie may outlive an unreachable server; the sign-in page still opens.
    }
    redirectToSignIn();
  }

  if (status === "signed-out") {
    if (pathname === "/login") return null;
    return (
      <Link href="/login" className="link-draw inline-flex min-h-11 items-center text-base text-ink">
        Sign in
      </Link>
    );
  }

  return (
    <div className="relative">
      <button
        ref={button}
        type="button"
        aria-label="Account"
        aria-expanded={open}
        aria-controls={menuId}
        aria-busy={status === "loading"}
        onClick={() => setOpen((v) => !v)}
        className="press group flex min-h-11 items-center gap-3.5 rounded-sm text-sm text-graphite"
      >
        <span className="grid size-[1.875rem] shrink-0 place-items-center rounded-full bg-tint text-xs font-semibold text-ink transition-colors group-hover:bg-ink group-hover:text-on-ink">
          {user ? initials(user.display_name) : null}
        </span>
        {user ? <span className="hidden whitespace-nowrap md:inline">{user.display_name}</span> : null}
      </button>
      <div
        id={menuId}
        ref={panel}
        hidden={!open}
        className="absolute top-[calc(100%+0.75rem)] right-0 w-72 origin-top-right rounded-md border border-line bg-card p-5 shadow-card"
      >
        {/* The bar shows no pages on a phone, as on the board; they live here instead. */}
        <nav aria-label="Pages" className="-mt-1 mb-3 border-b border-line pb-2 sm:hidden">
          <ul>
            {MAIN_PAGES.map((page) => {
              const current = pathname !== null && isCurrent(pathname, page.match);
              return (
                <li key={page.href}>
                  <Link
                    href={page.href}
                    aria-current={current ? "page" : undefined}
                    onClick={() => setOpen(false)}
                    className={`flex min-h-11 items-center font-heading text-[1.1875rem] ${
                      current ? "font-semibold text-ink" : "text-graphite hover:text-ink"
                    }`}
                  >
                    {page.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        {user ? (
          <>
            <p className="ky-display text-[1.375rem] text-ink">{user.display_name}</p>
            <p className="mt-1 text-sm text-muted">{user.group_name}</p>
          </>
        ) : (
          <p className="text-sm text-muted">{status === "error" ? NOT_LOADED : "Loading your account…"}</p>
        )}
        <hr className="my-3 border-line" />
        <Link
          href="/about"
          onClick={() => setOpen(false)}
          className="link-draw inline-flex min-h-11 items-center text-base text-ink"
        >
          Data and privacy
        </Link>
        {user ? (
          <button
            type="button"
            disabled={leaving}
            onClick={() => void leave()}
            className="flex min-h-11 w-full items-center text-left text-base text-ink transition-opacity hover:opacity-80 disabled:opacity-50"
          >
            {leaving ? "Signing out…" : "Sign out"}
          </button>
        ) : null}
      </div>
    </div>
  );
}
