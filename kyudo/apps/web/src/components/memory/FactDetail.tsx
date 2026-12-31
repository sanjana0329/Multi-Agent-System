// Owner: M01 Shiv
/**
 * The selected fact, beside the memory: what was saved, where it came from (source, who found
 * it and when, whether the Evidence Checker saw its source, where it was used), how sure Kyudo
 * is, and the original to open.
 */
import type { JSX, ReactNode } from "react";
import type { MemoryFact, MemoryModel } from "@/components/memory/memoryModel";
import { ConfidenceMeter } from "@/components/ui/ConfidenceMeter";
import type { Provenance } from "@/lib/contracts";
import { agentLabel, formatDayTime } from "@/lib/format";

export interface FactDetailProps {
  model: MemoryModel;
  fact: MemoryFact | null;
  provenance: Provenance | undefined;
}

/** Only web addresses become links: never javascript: or anything else from outside text. */
const isWebAddress = (url: string): boolean => /^https?:\/\//i.test(url);

export function FactDetail({ model, fact, provenance }: FactDetailProps): JSX.Element {
  if (!fact) {
    return <p className="ky-aside text-[1.0625rem] text-muted">Choose a fact to see where it came from.</p>;
  }
  const source = model.sources.find((s) => s.id === fact.sourceId);
  const sourceLabel = provenance?.source_label ?? source?.label ?? "Unknown source";
  const usedIn = fact.usedIn.map((use) => {
    const where = model.uses.find((u) => u.id === use.useId);
    if (!where) return use.useId;
    if (where.kind === "agenda") return `${where.title}, line ${use.line}`;
    if (where.kind === "email") return `The e-mail “${where.title}”`;
    return `The GitLab issue “${where.title}”`;
  });

  return (
    <div aria-live="polite">
      <p className="text-sm text-muted">Fact {fact.number}, selected</p>
      <h2 className="mt-1 font-heading text-[1.3125rem] leading-[1.3] font-semibold text-ink">{fact.label}</h2>

      <h3 className="ky-aside mt-4 mb-[7px] text-[0.9375rem] text-muted">Saved as</h3>
      <p className="flex flex-wrap items-center gap-1.5 text-[13.5px]">
        <span className="rounded-[6px] bg-tint px-[9px] py-[3px] font-medium text-ink">{fact.label}</span>
        <span className="text-muted">was taken from</span>
        <span className="rounded-[6px] bg-tint px-[9px] py-[3px] font-medium text-ink">{sourceLabel}</span>
      </p>

      <h3 className="ky-aside mt-4 mb-[7px] text-[0.9375rem] text-muted">Where it came from</h3>
      <ol className="relative before:absolute before:top-2 before:bottom-2.5 before:left-1 before:w-px before:bg-ink/35">
        <Step label="Source">{sourceLabel}</Step>
        <Step label="Found by">
          {fact.agent ? `the ${agentLabel(fact.agent)} agent` : "an agent"}
          {provenance ? `, ${formatDayTime(provenance.retrieved_at)}` : ""}
        </Step>
        {fact.usedIn.length > 0 ? <Step label="Checked by">the Evidence Checker: source found</Step> : null}
        <Step label="Used in" last>
          {usedIn.length > 0 ? usedIn.join("; ") : "Not used yet. It stays here for later runs."}
        </Step>
      </ol>

      {provenance ? (
        <div className="mt-3.5">
          <ConfidenceMeter value={provenance.confidence} label="How sure" />
        </div>
      ) : null}
      {provenance && isWebAddress(provenance.source_url) ? (
        <a
          href={provenance.source_url}
          target="_blank"
          rel="noopener noreferrer"
          className="link-draw mt-3 inline-flex min-h-11 items-center text-[13.5px] font-medium text-ink"
        >
          Open the original: {sourceLabel}
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      ) : null}
    </div>
  );
}

function Step(props: { label: string; last?: boolean; children: ReactNode }): JSX.Element {
  return (
    <li
      className={[
        "relative pl-5 text-[13.5px] text-graphite [&+&]:mt-[9px]",
        "before:absolute before:top-1.5 before:left-0 before:size-[9px] before:rounded-full before:border-[1.5px] before:border-ink",
        props.last ? "before:bg-ink" : "before:bg-canvas",
      ].join(" ")}
    >
      <span className="block text-[12.5px] text-muted">{props.label}</span>
      {props.children}
    </li>
  );
}
