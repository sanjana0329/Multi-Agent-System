"use client";
// Owner: M06 Savita · Phase 3
/**
 * What the Evidence Checker removed, and why: closed by default so the draft stays in front,
 * one click away for anyone who asks "what did Kyudo leave out?".
 */
import { type JSX, useId, useState } from "react";
import type { RemovedItem } from "@/lib/contracts";
import { EmptyState } from "@/components/ui/states";

/** "1 line removed …" or "3 lines removed …". */
function toggleLabel(count: number): string {
  return `${count} ${count === 1 ? "line" : "lines"} removed by the Evidence Checker`;
}

export function RemovedItems(props: { items: RemovedItem[] }): JSX.Element {
  const listId = useId();
  const [open, setOpen] = useState(false);

  if (props.items.length === 0) {
    return <EmptyState title="Nothing was removed.">Every line in this draft has a source.</EmptyState>;
  }
  return (
    <div className="rounded-md border border-line bg-card">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((isOpen) => !isOpen)}
        className="press flex min-h-12 w-full items-center justify-between gap-4 px-5 text-left text-base text-ink"
      >
        {toggleLabel(props.items.length)}
        <svg
          aria-hidden
          viewBox="0 0 16 16"
          className={`size-4 shrink-0 fill-none stroke-current stroke-[1.5] transition-transform duration-(--ky-motion-base) ${open ? "rotate-180" : ""}`}
        >
          <path d="M4 6l4 4 4-4" />
        </svg>
      </button>
      {open ? (
        <ul
          id={listId}
          aria-label="Removed by the Evidence Checker"
          className="divide-y divide-line border-t border-line"
        >
          {props.items.map((item) => (
            <li key={item.item_id} className="px-5 py-4">
              <p className="text-base text-muted line-through decoration-faint">{item.text}</p>
              <p className="mt-1 text-base text-ink">{item.reason}</p>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
