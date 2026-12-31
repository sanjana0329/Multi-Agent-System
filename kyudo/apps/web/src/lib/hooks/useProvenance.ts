"use client";

/** "Why?" for one open line: the sources behind an agenda item or e-mail of a run. */
import { useEffect, useState } from "react";
import { ApiError, getProvenance } from "@/lib/api";
import type { Provenance } from "@/lib/contracts";

export interface ProvenanceState {
  /** Every fact behind the line with its source; empty until loaded. */
  provenance: Provenance[];
  /** idle: no line is open. */
  status: "idle" | "loading" | "ready" | "error";
  /** Plain-language reason when loading failed, safe to show as it is. */
  error: string | null;
}

const IDLE: ProvenanceState = { provenance: [], status: "idle", error: null };
const LOADING: ProvenanceState = { provenance: [], status: "loading", error: null };
const FAILED = "The sources could not be loaded. Please try again.";

/** Loads the sources when `itemId` is set (the WhyPanel is open); `null` loads nothing. */
export function useProvenance(runId: string, itemId: string | null): ProvenanceState {
  const key = itemId === null ? null : `${runId}/${itemId}`;
  const [loaded, setLoaded] = useState<{ key: string; state: ProvenanceState } | null>(null);

  useEffect(() => {
    if (itemId === null || key === null) return;
    let active = true;
    getProvenance(runId, itemId)
      .then((provenance) => {
        if (active) setLoaded({ key, state: { provenance, status: "ready", error: null } });
      })
      .catch((error: unknown) => {
        const message = error instanceof ApiError ? error.message : FAILED;
        if (active) setLoaded({ key, state: { provenance: [], status: "error", error: message } });
      });
    return () => {
      active = false;
    };
  }, [runId, itemId, key]);

  if (key === null) return IDLE;
  // A result for an earlier line never shows for the line that is open now.
  return loaded?.key === key ? loaded.state : LOADING;
}
