"use client";

/** A list of runs with loading, empty and error states. Used by /runs and /inbox. */
import Link from "next/link";
import { type JSX, useCallback, useEffect, useState } from "react";
import { listRuns } from "@/lib/api";
import type { RunState, RunSummary } from "@/lib/contracts";
import { formatDayTime, runStateLabel } from "@/lib/format";
import { ProgressIcon } from "@/components/run/ProgressIcon";
import { runStateMark } from "@/components/run/trace";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";

type State = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; runs: RunSummary[] };

function href(run: RunSummary): string {
  return run.status === "awaiting_approval" ? `/inbox/${run.id}` : `/run/${run.id}`;
}

export function RunList({
  load = listRuns,
  only,
  emptyText = "No runs yet.",
}: {
  load?: () => Promise<RunSummary[]>;
  only?: RunState;
  emptyText?: string;
}): JSX.Element {
  const [state, setState] = useState<State>({ kind: "loading" });

  const fetchRuns = useCallback(() => {
    load()
      .then((runs) => setState({ kind: "ready", runs: only ? runs.filter((r) => r.status === only) : runs }))
      .catch((error: unknown) =>
        setState({ kind: "error", message: error instanceof Error ? error.message : "Something went wrong." }),
      );
  }, [load, only]);

  useEffect(fetchRuns, [fetchRuns]);

  if (state.kind === "loading") {
    return <LoadingState label="Loading runs" />;
  }

  if (state.kind === "error") {
    return (
      <ErrorState
        message={state.message}
        onRetry={() => {
          setState({ kind: "loading" });
          fetchRuns();
        }}
      />
    );
  }

  if (state.runs.length === 0) {
    return <EmptyState title={emptyText} action={{ href: "/goal", label: "Set a goal" }} />;
  }

  return (
    <ul className="divide-y divide-line overflow-hidden rounded-md border border-line bg-card shadow-card">
      {state.runs.map((run) => (
        <li key={run.id}>
          <Link
            href={href(run)}
            className="group grid grid-cols-[1.5rem_minmax(0,1fr)] items-start gap-x-4 gap-y-1 px-5 py-4 transition-colors hover:bg-sunken/50 sm:grid-cols-[1.5rem_minmax(0,1fr)_auto] sm:items-center"
          >
            <ProgressIcon state={runStateMark(run.status)} className="mt-0.5 size-5 sm:mt-0" />
            <span className="text-[1.05rem] leading-snug font-medium text-ink decoration-line-strong underline-offset-4 group-hover:underline">
              {run.goal}
            </span>
            <span className="col-start-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-muted sm:col-start-3 sm:justify-end">
              <time dateTime={run.created_at} className="tabular-nums">
                {formatDayTime(run.created_at)}
              </time>
              <span className={run.status === "awaiting_approval" ? "font-medium text-coral-deep" : "text-ink"}>
                {runStateLabel(run.status)}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
