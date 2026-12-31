"use client";
// Owner: M04 Khushi · Phase 2
/**
 * Why? panel: where one statement came from. Every fact behind it reads like a footnote:
 * the source, the agent that found it, when it was read and how sure we are.
 */
import { type JSX, useEffect, useId, useRef } from "react";
import type { Provenance } from "@/lib/contracts";
import { ConfidenceMeter } from "@/components/ui/ConfidenceMeter";
import { SourceChip } from "@/components/ui/SourceChip";
import { EmptyState } from "@/components/ui/states";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { agentLabel, formatDayTime } from "@/lib/format";

/** Which icon the source chip shows, read from the link. */
function sourceKind(url: string): Parameters<typeof SourceChip>[0]["kind"] {
  if (url.includes("arxiv.org")) return "arxiv";
  if (url.includes("dblp.org")) return "dblp";
  if (url.includes("gitlab")) return "gitlab";
  if (url.endsWith(".ics")) return "calendar";
  return "file";
}

/** Keeps Tab inside the panel: after the last link comes "Close" again, and the other way round. */
function keepTabInside(event: KeyboardEvent, panel: HTMLElement): void {
  const stops = panel.querySelectorAll<HTMLElement>("a[href], button");
  const first = stops[0];
  const last = stops[stops.length - 1];
  const focused = document.activeElement;
  const isOutside = !panel.contains(focused);
  if (event.shiftKey && (isOutside || focused === first)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (isOutside || focused === last)) {
    event.preventDefault();
    first.focus();
  }
}

/** Says plainly that nothing backs the statement. */
function NoSource(): JSX.Element {
  return <EmptyState title="No source found">No source, no statement: Kyudo does not use this.</EmptyState>;
}

/** One numbered footnote: a fact and the source behind it. */
function FactNote({ fact, number }: { fact: Provenance; number: number }): JSX.Element {
  const hasSource = fact.source_url !== "" && fact.verification !== "no_source";
  return (
    <li className="grid grid-cols-[1.5rem_minmax(0,1fr)] py-5">
      <span aria-hidden="true" className="font-heading text-base leading-8 text-muted tabular-nums">
        {number}
      </span>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {hasSource ? (
            <SourceChip href={fact.source_url} label={fact.source_label} kind={sourceKind(fact.source_url)} />
          ) : null}
          <StatusBadge status={hasSource ? fact.verification : "no_source"} />
        </div>
        {hasSource ? null : <NoSource />}
        <div className="text-base">
          <p className="text-ink">
            {hasSource ? "Found" : "Suggested"} by the {agentLabel(fact.agent)} agent
          </p>
          <p className="text-muted">
            {hasSource ? "Read" : "Checked"}{" "}
            <time dateTime={fact.retrieved_at}>{formatDayTime(fact.retrieved_at)}</time>
          </p>
        </div>
        <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4">
          <ConfidenceMeter value={fact.confidence} />
          {hasSource ? (
            <a
              href={fact.source_url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Open original: ${fact.source_label} (opens in a new tab)`}
              className="inline-flex min-h-11 items-center text-base font-medium text-ink underline decoration-line-strong underline-offset-4 transition-colors duration-(--ky-motion-fast) hover:decoration-ink"
            >
              Open original
            </a>
          ) : null}
        </div>
      </div>
    </li>
  );
}

export function WhyPanel(props: {
  open: boolean;
  title: string;
  provenance: Provenance[];
  onClose: () => void;
}): JSX.Element {
  const { open, onClose } = props;
  const headingId = useId();
  const panelRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  // Focus starts on "Close" and goes back to the button that opened the panel.
  useEffect(() => {
    if (!open) return;
    const trigger = document.activeElement;
    closeRef.current?.focus();
    return () => {
      if (trigger instanceof HTMLElement) trigger.focus();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function handleKey(event: KeyboardEvent): void {
      if (event.key === "Escape") onClose();
      if (event.key === "Tab" && panelRef.current) keepTabInside(event, panelRef.current);
    }
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  if (!open) return <></>;
  return (
    <div className="fixed inset-0 z-50">
      <div
        data-testid="why-backdrop"
        aria-hidden="true"
        onClick={onClose}
        className="absolute inset-0 touch-none bg-ink/40 transition-opacity duration-(--ky-motion-slow) ease-ky starting:opacity-0"
      />
      <section
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        className="absolute inset-x-0 bottom-0 flex max-h-[85dvh] flex-col rounded-t-md border-t border-line bg-card transition-transform duration-(--ky-motion-slow) ease-ky sm:inset-y-0 sm:left-auto sm:max-h-none sm:w-[28rem] sm:rounded-none sm:border-t-0 sm:border-l max-sm:starting:translate-y-full sm:starting:translate-x-full"
      >
        <header className="flex items-start justify-between gap-4 border-b border-line px-5 py-4 sm:px-8 sm:py-6">
          <h2 id={headingId} className="min-w-0 text-xl text-ink">
            <span className="block text-base text-muted">Why?</span> {props.title}
          </h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className="press min-h-11 shrink-0 rounded-sm border border-line px-3 text-base text-ink hover:border-ink"
          >
            Close
          </button>
        </header>
        <div className="overflow-y-auto overscroll-contain px-5 pb-6 sm:px-8">
          {props.provenance.length === 0 ? (
            <div className="pt-6">
              <NoSource />
            </div>
          ) : (
            <ol className="divide-y divide-line">
              {props.provenance.map((fact, index) => (
                <FactNote key={`${fact.fact_id}-${fact.source_url}`} fact={fact} number={index + 1} />
              ))}
            </ol>
          )}
        </div>
      </section>
    </div>
  );
}
