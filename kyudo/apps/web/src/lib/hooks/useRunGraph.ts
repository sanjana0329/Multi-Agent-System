"use client";

/** The live knowledge graph of a run: facts and their sources, growing while the agents work. */
import { useCallback } from "react";
import { getGraph } from "@/lib/api";
import type { GraphElements } from "@/lib/contracts";
import { usePolled } from "@/lib/hooks/usePolled";

/** How often the graph asks again while agents are at work. */
export const RUN_GRAPH_REFRESH_MS = 3000;

export interface RunGraphState {
  /** Facts and sources so far; kept while a later reload fails. */
  elements: GraphElements | null;
  status: "loading" | "ready" | "error";
  /** Plain-language reason when loading failed, safe to show as it is. */
  error: string | null;
}

/** Loads the graph once, and again every few seconds while `live` (the run is working). */
export function useRunGraph(runId: string, live: boolean): RunGraphState {
  const load = useCallback(() => getGraph(runId), [runId]);
  const { data, status, error } = usePolled(load, {
    key: runId,
    live,
    refreshMs: RUN_GRAPH_REFRESH_MS,
    failed: "The knowledge graph could not be loaded right now.",
  });
  return { elements: data, status, error };
}
