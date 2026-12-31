// Owner: M04 Khushi · Phase 1
/**
 * /ui: the trust components in every state, with fictional examples from the demo week.
 * The reference page for everyone building a Kyudo screen.
 */
import type { JSX, ReactNode } from "react";
import type { Metadata } from "next";
import { ConfidenceMeter } from "@/components/ui/ConfidenceMeter";
import { SourceChip } from "@/components/ui/SourceChip";
import { StatusBadge } from "@/components/ui/StatusBadge";
import type { Provenance } from "@/lib/contracts";

export const metadata: Metadata = { title: "Trust components" };

const STATUSES: { status: Provenance["verification"]; meaning: string }[] = [
  { status: "verified", meaning: "The Evidence Checker found this fact in its source." },
  { status: "not_checked", meaning: "The fact has a source, but the check has not run yet." },
  { status: "no_source", meaning: "Nothing backs this up, so it never reaches a draft." },
  { status: "suspicious", meaning: "The source says something different. A person should look." },
];

const CONFIDENCES: { value: number; fact: string }[] = [
  { value: 0.92, fact: "Abstract for P3's thesis is due Fri 18 Dec" },
  { value: 0.61, fact: "P2 presents at Thursday's group meeting" },
  { value: 0.18, fact: "The workshop moved to room 1/336" },
];

const SOURCES: Parameters<typeof SourceChip>[0][] = [
  { kind: "gitlab", label: "Issue #14", href: "https://gitlab.example.org/vsr-demo/kyudo-demo/-/issues/14" },
  { kind: "arxiv", label: "2611.00128", href: "https://arxiv.example.org/abs/2611.00128" },
  { kind: "dblp", label: "P2's publications", href: "https://dblp.example.org/pid/p2" },
  { kind: "calendar", label: "Group meeting, Thu 17 Dec", href: "https://calendar.example.org/vsr-demo.ics" },
  { kind: "file", label: "theses.yaml", href: "https://files.example.org/vsr-demo/theses.yaml" },
];

interface SpecimenProps {
  id: string;
  title: string;
  intro: string;
  children: ReactNode;
}

function Specimen({ id, title, intro, children }: SpecimenProps): JSX.Element {
  return (
    <section aria-labelledby={id} className="grid gap-5 border-t border-line pt-8 md:grid-cols-[14rem_1fr] md:gap-10">
      <div className="space-y-1.5">
        <h2 id={id} className="text-xl font-semibold text-ink">
          {title}
        </h2>
        <p className="text-base text-muted">{intro}</p>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

export default function UiPage(): JSX.Element {
  return (
    <main className="mx-auto w-full max-w-5xl space-y-12 px-5 py-10 sm:px-8 sm:py-14">
      <header className="max-w-2xl space-y-3">
        <p className="text-sm font-medium text-muted">Design system</p>
        <h1 className="text-3xl font-semibold text-ink sm:text-4xl">Trust components</h1>
        <p className="text-lg text-muted">
          Every fact in Kyudo shows where it came from, how far it was checked and how sure we are. These three pieces
          say it the same way on every screen.
        </p>
      </header>

      <section aria-labelledby="ui-context" className="space-y-4">
        <h2 id="ui-context" className="text-xl font-semibold text-ink">
          In context
        </h2>
        <article className="max-w-2xl rounded-md border border-line bg-card p-5 sm:p-6">
          <p className="text-lg text-ink">Abstract for P3&apos;s thesis is due Fri 18 Dec.</p>
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3">
            <SourceChip kind="file" label="theses.yaml" href="https://files.example.org/vsr-demo/theses.yaml" />
            <StatusBadge status="verified" size="sm" />
            <ConfidenceMeter value={0.92} />
          </div>
        </article>
      </section>

      <Specimen
        id="ui-status"
        title="Status badge"
        intro="The Evidence Checker's result. Icon and word always, colour only as a second signal."
      >
        <ul className="divide-y divide-line rounded-md border border-line bg-card">
          {STATUSES.map(({ status, meaning }) => (
            <li key={status} className="grid gap-3 p-4 sm:grid-cols-[9rem_6.5rem_1fr] sm:items-center sm:gap-4">
              <StatusBadge status={status} />
              <StatusBadge status={status} size="sm" />
              <p className="text-base text-muted">{meaning}</p>
            </li>
          ))}
        </ul>
      </Specimen>

      <Specimen
        id="ui-confidence"
        title="Confidence meter"
        intro="How sure we are, from 0 to 100 percent. Values outside the range are clamped."
      >
        <ul className="divide-y divide-line rounded-md border border-line bg-card">
          {CONFIDENCES.map(({ value, fact }) => (
            <li key={fact} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
              <p className="text-base text-ink">{fact}</p>
              <ConfidenceMeter value={value} />
            </li>
          ))}
          <li className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
            <p className="text-base text-ink">With its own label</p>
            <ConfidenceMeter value={0.74} label="Name match" />
          </li>
        </ul>
      </Specimen>

      <Specimen id="ui-source" title="Source chip" intro="Where a fact came from. Opens the original in a new tab.">
        <ul className="flex flex-wrap gap-2.5">
          {SOURCES.map((source) => (
            <li key={source.kind} className="max-w-full">
              <SourceChip {...source} />
            </li>
          ))}
        </ul>
      </Specimen>
    </main>
  );
}
