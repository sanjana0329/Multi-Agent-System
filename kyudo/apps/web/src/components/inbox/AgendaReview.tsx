"use client";
// Owner: M06 Savita · Phase 3
/**
 * The agenda as the meeting will read it: numbered lines, each with the Evidence Checker's
 * result, its kind, its owner and a "Why?" that shows the sources behind it.
 */
import type { JSX } from "react";
import type { AgendaItem } from "@/lib/contracts";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { usePeople } from "@/lib/hooks/usePeople";
import { personName } from "@/lib/people";

const KIND_WORDS: Record<AgendaItem["kind"], string> = {
  update: "Update",
  decision: "Decision",
  deadline: "Deadline",
  paper: "Paper",
  action_item: "Action item",
};

export function AgendaReview(props: { items: AgendaItem[]; onWhy: (itemId: string) => void }): JSX.Element {
  const { people } = usePeople();
  return (
    <ol aria-label="Agenda" className="divide-y divide-line rounded-md border border-line bg-card">
      {props.items.map((item, index) => (
        <li key={item.id} className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-2 px-5 py-4 sm:px-6">
          <span aria-hidden className="font-heading text-base leading-7 text-muted tabular-nums">
            {index + 1}
          </span>
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted">
              <StatusBadge status={item.verification} size="sm" />
              <span>{KIND_WORDS[item.kind]}</span>
              {item.owner ? (
                <>
                  <span aria-hidden>·</span>
                  <span>Owner {personName(people, item.owner)}</span>
                </>
              ) : null}
            </p>
            <p className="mt-1 text-base text-ink">{item.text}</p>
            <button
              type="button"
              onClick={() => props.onWhy(item.id)}
              aria-label={`Why? ${item.text}`}
              className="press mt-2 -ml-2 min-h-11 px-2 text-base text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink"
            >
              Why?
            </button>
          </div>
        </li>
      ))}
    </ol>
  );
}
