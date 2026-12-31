// Owner: M01 Shiv
/**
 * The underlined tabs over a list ("All (5)", "Waiting for you (1)"), as on the board: grey words
 * on a ruled line, the chosen one in ink with a 2 px ink underline.
 */
import type { JSX } from "react";

export interface FilterTabsProps<Key extends string> {
  /** What the tabs choose, for screen readers, e.g. "Show runs". */
  label: string;
  tabs: { key: Key; label: string }[];
  value: Key;
  onChange: (key: Key) => void;
}

export function FilterTabs<Key extends string>({ label, tabs, value, onChange }: FilterTabsProps<Key>): JSX.Element {
  return (
    <div
      role="group"
      aria-label={label}
      className="mt-[1.375rem] flex [scrollbar-width:none] gap-[1.375rem] overflow-x-auto border-b border-line"
    >
      {tabs.map((tab) => {
        const on = tab.key === value;
        return (
          <button
            key={tab.key}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(tab.key)}
            className={[
              "flex min-h-11 shrink-0 items-end pb-[9px] text-[0.90625rem] whitespace-nowrap transition-colors",
              on ? "font-medium text-ink shadow-[inset_0_-2px_var(--color-ink)]" : "text-muted hover:text-ink",
            ].join(" ")}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
