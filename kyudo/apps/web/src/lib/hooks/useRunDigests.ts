"use client";

// Owner: M01 Shiv
/**
 * What each run found, for the runs table: its plan, memory and draft, read once per run. A part
 * that cannot be read (a run that stopped has no draft) stays empty; the others still count.
 */
import { useEffect, useState } from "react";
import { type RunDigest, digestOf } from "@/components/runs/runsModel";
import { getDraft, getGraph, getRun } from "@/lib/api";
import type { RunSummary } from "@/lib/contracts";

const settled = <T>(result: PromiseSettledResult<T>): T | null => (result.status === "fulfilled" ? result.value : null);

/** Reads one run's plan, memory and draft; the draft only once it exists. */
async function readDigest(run: RunSummary): Promise<RunDigest> {
  const hasDraft = run.status === "awaiting_approval" || run.status === "done";
  const [detail, graph, draft] = await Promise.allSettled([
    getRun(run.id),
    getGraph(run.id),
    hasDraft ? getDraft(run.id) : Promise.reject(new Error("No draft yet")),
  ]);
  return digestOf(settled(detail)?.plan ?? null, settled(graph), settled(draft));
}

/** Digests by run id; a run is missing until its parts are read. */
export function useRunDigests(runs: RunSummary[] | null): ReadonlyMap<string, RunDigest> {
  const [digests, setDigests] = useState<ReadonlyMap<string, RunDigest>>(new Map());
  const key = runs?.map((run) => `${run.id}:${run.status}`).join(",") ?? "";

  useEffect(() => {
    if (!runs || runs.length === 0) return;
    let live = true;
    void Promise.all(runs.map(async (run) => [run.id, await readDigest(run)] as const)).then((entries) => {
      if (live) setDigests(new Map(entries));
    });
    return () => {
      live = false;
    };
    // The key says when the runs or their states changed; the array itself is new each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return digests;
}
