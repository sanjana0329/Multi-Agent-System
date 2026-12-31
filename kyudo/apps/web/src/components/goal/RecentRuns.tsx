"use client";

// Owner: M01 Shiv
/**
 * "Recent runs" in the goal page's margin, as on the board: the three newest runs as notes, each
 * with its start, its goal (a link to its draft or its run) and either its state or what it found.
 */
import Link from "next/link";
import { type JSX, useCallback, useEffect, useState } from "react";
import { RunStatePill } from "@/components/runs/RunStatePill";
import { foundLine, runPill } from "@/components/runs/runsModel";
import { MarginNote, MarginNotes } from "@/components/shell/PageFrame";
import { LoadingState } from "@/components/ui/states";
import { listRuns } from "@/lib/api";
import type { RunSummary } from "@/lib/contracts";
import { formatDayTime } from "@/lib/format";
import { useRunDigests } from "@/lib/hooks/useRunDigests";

const RECENT_RUNS = 3;

type Loaded = { kind: "loading" } | { kind: "error" } | { kind: "ready"; runs: RunSummary[] };

export function RecentRuns(): JSX.Element {
  const [loaded, setLoaded] = useState<Loaded>({ kind: "loading" });
  const runs = loaded.kind === "ready" ? loaded.runs : [];
  const digests = useRunDigests(runs);

  const load = useCallback(() => {
    let live = true;
    listRuns()
      .then((all) => {
        if (live) setLoaded({ kind: "ready", runs: all.slice(0, RECENT_RUNS) });
      })
      .catch(() => {
        if (live) setLoaded({ kind: "error" });
      });
    return () => {
      live = false;
    };
  }, []);

  useEffect(load, [load]);

  if (loaded.kind === "loading") {
    return (
      <div className="mt-[1.125rem]">
        <LoadingState label="Loading runs" rows={2} />
      </div>
    );
  }
  if (loaded.kind === "error") {
    return (
      <p className="mt-[1.125rem] text-[0.84375rem] text-muted">
        The runs could not be loaded.{" "}
        <button
          type="button"
          onClick={() => {
            setLoaded({ kind: "loading" });
            load();
          }}
          className="min-h-11 font-medium text-ink underline underline-offset-[3px]"
        >
          Try again
        </button>
      </p>
    );
  }
  if (runs.length === 0) {
    return <p className="mt-[1.125rem] text-[0.84375rem] text-muted">No runs yet. Your first goal will appear here.</p>;
  }

  return (
    <>
      <MarginNotes>
        {runs.map((run) => {
          const digest = digests.get(run.id);
          const waiting = run.status === "awaiting_approval";
          return (
            <MarginNote
              key={run.id}
              day={formatDayTime(run.created_at)}
              title={
                <Link
                  href={waiting ? `/inbox/${run.id}` : `/run/${run.id}`}
                  className="decoration-1 underline-offset-[3px] hover:text-ink hover:underline"
                >
                  {run.goal}
                </Link>
              }
            >
              {run.status === "done" ? (
                digest ? (
                  <span className="block">{foundLine(digest)}</span>
                ) : null
              ) : (
                <span className="mt-1 block">
                  <RunStatePill pill={runPill(run.status)} />
                </span>
              )}
            </MarginNote>
          );
        })}
      </MarginNotes>
      <Link
        href="/runs"
        className="mt-3 inline-flex min-h-11 items-center text-[0.84375rem] font-medium text-ink underline decoration-1 underline-offset-[3px]"
      >
        All runs
      </Link>
    </>
  );
}
