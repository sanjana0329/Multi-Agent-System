"use client";

// Owner: M01 Shiv
/** The moon in the top bar: switches between the light and the dark notebook, and remembers it. */
import type { JSX } from "react";
import { useTheme } from "@/lib/hooks/useTheme";
import { setTheme } from "@/lib/theme";

export function ThemeToggle(): JSX.Element {
  const dark = useTheme() === "dark";
  return (
    <button
      type="button"
      aria-label="Dark mode"
      aria-pressed={dark}
      onClick={() => setTheme(dark ? "light" : "dark")}
      className="press grid size-8 place-items-center rounded-[8px] border border-line text-muted hover:border-line-strong hover:text-ink"
    >
      {dark ? (
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 fill-current">
          <circle cx="12" cy="12" r="4.5" />
          <path
            d="M12 1.8v2.6M12 19.6v2.6M1.8 12h2.6M19.6 12h2.6M4.8 4.8l1.8 1.8M17.4 17.4l1.8 1.8M4.8 19.2l1.8-1.8M17.4 6.6l1.8-1.8"
            className="fill-none stroke-current"
            strokeWidth={1.8}
            strokeLinecap="round"
          />
        </svg>
      ) : (
        <svg aria-hidden="true" viewBox="0 0 20 20" className="size-4 fill-current">
          <path d="M15.5 12.6A6.6 6.6 0 0 1 7.4 4.5a6.6 6.6 0 1 0 8.1 8.1Z" />
        </svg>
      )}
    </button>
  );
}
