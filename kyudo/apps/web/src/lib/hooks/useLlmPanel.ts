"use client";

/** Behind the scenes: a run's LLM calls and limits, refreshed while the run is working. */
import { useCallback } from "react";
import { getLlmPanel } from "@/lib/api";
import type { LlmPanel } from "@/lib/contracts";
import { usePolled } from "@/lib/hooks/usePolled";

/** How often the panel asks again while agents are at work. */
export const LLM_PANEL_REFRESH_MS = 2000;

export interface LlmPanelState {
  /** The latest panel; kept while a later reload fails. */
  panel: LlmPanel | null;
  status: "loading" | "ready" | "error";
  /** Plain-language reason when loading failed, safe to show as it is. */
  error: string | null;
}

/** Loads the panel once, and again every few seconds while `live` (the run is working). */
export function useLlmPanel(runId: string, live: boolean): LlmPanelState {
  const load = useCallback(() => getLlmPanel(runId), [runId]);
  const { data, status, error } = usePolled(load, {
    key: runId,
    live,
    refreshMs: LLM_PANEL_REFRESH_MS,
    failed: "The LLM calls could not be loaded right now.",
  });
  return { panel: data, status, error };
}
