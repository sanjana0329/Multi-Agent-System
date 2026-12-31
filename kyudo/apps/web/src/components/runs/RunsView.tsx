"use client";

// Owner: M01 Shiv
/**
 * The runs page as on the board: since when, the title and one italic line; tabs for all runs,
 * those waiting for you and those sent; a ruled table (started, goal with who worked on it, the
 * agents as dots in their hues, what was found, the state); and the totals in the margin.
 * On a phone each row stacks into a short note.
 */
import Link from "next/link";
import { type JSX, useCallback, useEffect, useState } from "react";
import { agentHue } from "@/components/brand/agentHue";
import { RunStatePill } from "@/components/runs/RunStatePill";
import {
  type RunDigest,
  type RunFilter,
  foundLine,
  monthTotals,
  runFilters,
  runPill,
  sinceLine,
  teamLine,
} from "@/components/runs/runsModel";
import { FilterTabs } from "@/components/shell/FilterTabs";
import { MarginNote, MarginNotes, PageFrame } from "@/components/shell/PageFrame";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { listRuns } from "@/lib/api";
import type { RunSummary } from "@/lib/contracts";
import { agentLabel, formatDayTime } from "@/lib/format";
import { useRunDigests } from "@/lib/hooks/useRunDigests";

type Loaded = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; runs: RunSummary[] };

const STATUS = "Every goal Kyudo worked on, with what it found and what you approved.";
const COLUMNS = "sm:grid-cols-[8.125rem_minmax(0,1fr)_6.875rem_7.5rem_9.375rem]";

/** Where a run opens: its draft while it waits for you, otherwise its run page. */
const hrefOf = (run: RunSummary) => (run.status === "awaiting_approval" ? `/inbox/${run.id}` : `/run/${run.id}`);

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

export function RunsView({ load = listRuns }: { load?: () => Promise<RunSummary[]> }): JSX.Element {
  const [loaded, setLoaded] = useState<Loaded>({ kind: "loading" });
  const [filter, setFilter] = useState<RunFilter["key"]>("all");

  const fetchRuns = useCallback(() => {
    load()
      .then((runs) => setLoaded({ kind: "ready", runs }))
      .catch((error: unknown) =>
        setLoaded({ kind: "error", message: error instanceof Error ? error.message : "The runs could not be loaded." }),
      );
  }, [load]);
  useEffect(fetchRuns, [fetchRuns]);

  const runs = loaded.kind === "ready" ? loaded.runs : null;
  const digests = useRunDigests(runs);
  const totals = runs ? monthTotals(runs, digests) : null;

  const margin = totals ? (
    <MarginNotes>
      <MarginNote title={plural(totals.facts, "fact") + " found"}>every one with its source</MarginNote>
      <MarginNote title={`${plural(totals.removed, "line")} taken out`}>no source was found for them</MarginNote>
      <MarginNote title={`${plural(totals.decided, "draft")} decided by you`}>none sent without you</MarginNote>
    </MarginNotes>
  ) : null;

  return (
    <PageFrame meta={runs ? sinceLine(runs) : " "} title="Runs" status={STATUS} marginTitle="So far" margin={margin}>
      {loaded.kind === "loading" ? (
        <div className="mt-8">
          <LoadingState label="Loading runs" />
        </div>
      ) : loaded.kind === "error" ? (
        <div className="mt-8">
          <ErrorState
            message={loaded.message}
            onRetry={() => {
              setLoaded({ kind: "loading" });
              fetchRuns();
            }}
          />
        </div>
      ) : loaded.runs.length === 0 ? (
        <div className="mt-8">
          <EmptyState title="No runs yet" action={{ href: "/goal", label: "Set a goal" }}>
            Write one sentence and Kyudo plans the rest.
          </EmptyState>
        </div>
      ) : (
        <RunsTable runs={loaded.runs} digests={digests} filter={filter} onFilter={setFilter} />
      )}
    </PageFrame>
  );
}

function RunsTable(props: {
  runs: RunSummary[];
  digests: ReadonlyMap<string, RunDigest>;
  filter: RunFilter["key"];
  onFilter: (key: RunFilter["key"]) => void;
}): JSX.Element {
  const filters = runFilters(props.runs);
  const active = filters.find((f) => f.key === props.filter) ?? filters[0];
  const shown = props.runs.filter(active.keeps);

  return (
    <>
      <FilterTabs label="Show runs" tabs={filters} value={active.key} onChange={props.onFilter} />
      <div className="mt-2">
        <div
          aria-hidden="true"
          className={`ky-aside hidden gap-4 border-b border-line py-2.5 text-[0.9375rem] text-muted sm:grid ${COLUMNS}`}
        >
          <span>Started</span>
          <span>Goal</span>
          <span>Agents</span>
          <span>Found</span>
          <span>Status</span>
        </div>
        {shown.length === 0 ? (
          <p className="ky-aside border-b border-line py-6 text-[1.0625rem] text-muted">No runs here.</p>
        ) : (
          <ul aria-label="Runs">
            {shown.map((run) => (
              <RunRow key={run.id} run={run} digest={props.digests.get(run.id)} />
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

function RunRow({ run, digest }: { run: RunSummary; digest: RunDigest | undefined }): JSX.Element {
  const [day, time] = formatDayTime(run.created_at).split(", ");
  const agents = digest?.agents ?? null;
  return (
    <li
      className={`relative grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 border-b border-line py-[0.9375rem] text-[0.84375rem] text-muted transition-[background-color,box-shadow] hover:bg-tint hover:shadow-[-1.25rem_0_0_var(--color-tint),1.25rem_0_0_var(--color-tint)] sm:items-center sm:gap-4 ${COLUMNS}`}
    >
      <span className="order-2 col-span-2 sm:order-none sm:col-span-1">
        <time dateTime={run.created_at}>
          {day}
          <small className="text-[0.78125rem] sm:mt-0.5 sm:block">
            <span className="sm:hidden">, </span>
            {time}
          </small>
        </time>
      </span>
      <span className="order-1 min-w-0 sm:order-none">
        <Link
          href={hrefOf(run)}
          className="block font-heading text-[1.1875rem] leading-[1.3] text-graphite after:absolute after:inset-0 hover:text-ink focus-visible:outline-none focus-visible:after:rounded-sm focus-visible:after:ring-2 focus-visible:after:ring-ink"
        >
          {run.goal}
        </Link>
        <small className="mt-0.5 block text-[0.78125rem]">{digest ? teamLine(agents, run.status) : " "}</small>
      </span>
      <span
        className="order-3 col-span-2 flex gap-1 sm:order-none sm:col-span-1"
        aria-label={agents ? `Agents: ${agents.map(agentLabel).join(", ")}` : undefined}
        role={agents ? "img" : undefined}
      >
        {(agents ?? []).map((agent, index) => (
          <span key={`${agent}-${index}`} className={`size-[7px] rounded-full ${agentHue(agent).solid}`} />
        ))}
      </span>
      <span className="order-4 col-span-2 sm:order-none sm:col-span-1">{digest ? foundLine(digest) : " "}</span>
      <span className="order-1 self-start sm:order-none sm:self-center">
        <RunStatePill pill={runPill(run.status)} />
      </span>
    </li>
  );
}
