// Owner: M01 Shiv
/**
 * The draft page's footnotes and its "Why is this here?": every source gets one number in reading
 * order (a source that comes back keeps its number, like footnotes in a paper), and a line is
 * explained by its sources, who found them and when, the Evidence Checker's result, and how sure
 * it is: as sure as its least sure fact. Pure, so the margin and the tests agree.
 */
import type { Provenance, Verification } from "@/lib/contracts";
import { agentLabel, formatDayTime } from "@/lib/format";

export interface Footnote {
  n: number;
  label: string;
}

/** Footnotes per item id; an item whose sources are not loaded yet has none. */
export function footnotes(
  items: { id: string }[],
  sources: ReadonlyMap<string, Provenance[]>,
): Map<string, Footnote[]> {
  const numbers = new Map<string, number>();
  const notes = new Map<string, Footnote[]>();
  for (const item of items) {
    const labels = [...new Set((sources.get(item.id) ?? []).map((proof) => proof.source_label))];
    notes.set(
      item.id,
      labels.map((label) => {
        if (!numbers.has(label)) numbers.set(label, numbers.size + 1);
        return { n: numbers.get(label) ?? 0, label };
      }),
    );
  }
  return notes;
}

export interface WhyStep {
  label: string;
  text: string;
}

export interface Why {
  steps: WhyStep[];
  /** 0 to 1: the least sure fact behind the line. */
  sure: number;
  /** Originals that can be opened. */
  links: { label: string; href: string }[];
}

/** The worst result wins: one doubtful fact makes the line doubtful. */
const WORST: Verification[] = ["no_source", "suspicious", "not_checked", "verified"];
const CHECKED: Record<Verification, string> = {
  verified: "the Evidence Checker: source found",
  not_checked: "not checked yet",
  suspicious: "the Evidence Checker: looks doubtful, read the source",
  no_source: "the Evidence Checker: no source found",
};

/** "the Project agent", "the Project and Meeting agents". */
function foundBy(agents: string[]): string {
  const names = agents.map(agentLabel);
  if (names.length === 1) return `the ${names[0]} agent`;
  return `the ${names.slice(0, -1).join(", ")} and ${names[names.length - 1]} agents`;
}

/** Why one line (or e-mail, or issue) is in the draft; `lineLabel` names the last step. */
export function whyChain(provenance: Provenance[], line: string, lineLabel = "Line"): Why {
  const labels = [...new Set(provenance.map((proof) => proof.source_label))];
  const agents = [...new Set(provenance.map((proof) => proof.agent))];
  const first = provenance.map((proof) => proof.retrieved_at).sort((a, b) => Date.parse(a) - Date.parse(b))[0];
  const worst = WORST.find((state) => provenance.some((proof) => proof.verification === state)) ?? "not_checked";
  const seen = new Set<string>();
  return {
    steps: [
      { label: "Source", text: labels.join("; ") },
      { label: "Found by", text: first ? `${foundBy(agents)}, ${formatDayTime(first).replace(", ", " at ")}` : "—" },
      { label: "Checked by", text: CHECKED[worst] },
      { label: lineLabel, text: line },
    ],
    sure: provenance.length ? Math.min(...provenance.map((proof) => proof.confidence)) : 0,
    links: provenance.flatMap((proof) => {
      if (!/^https?:\/\//.test(proof.source_url) || seen.has(proof.source_url)) return [];
      seen.add(proof.source_url);
      return [{ label: proof.source_label, href: proof.source_url }];
    }),
  };
}
