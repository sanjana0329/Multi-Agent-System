"use client";

// Owner: M01 Shiv
/**
 * What the inbox shows: every run that waits for a decision, with its draft and plan, and the
 * runs already decided. A run whose draft cannot be read is left out of the list, not the page.
 */
import { useCallback, useEffect, useState } from "react";
import { getDraft, getRun, listRuns } from "@/lib/api";
import type { Draft, Plan, RunSummary } from "@/lib/contracts";

export interface WaitingRun {
  run: RunSummary;
  draft: Draft;
  plan: Plan | null;
}

export type InboxState =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; waiting: WaitingRun[]; decided: RunSummary[] };

/** Reads the inbox; `retry` starts again after an error. */
export function useInbox(): { state: InboxState; retry: () => void } {
  const [state, setState] = useState<InboxState>({ kind: "loading" });

  const load = useCallback(() => {
    let live = true;
    listRuns()
      .then(async (runs) => {
        const open = runs.filter((run) => run.status === "awaiting_approval");
        const read = await Promise.allSettled(
          open.map(async (run) => {
            const [draft, detail] = await Promise.all([getDraft(run.id), getRun(run.id).catch(() => null)]);
            return { run, draft, plan: detail?.plan ?? null };
          }),
        );
        const waiting = read.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
        if (live) setState({ kind: "ready", waiting, decided: runs.filter((run) => run.status === "done") });
      })
      .catch((error: unknown) => {
        if (live) {
          setState({
            kind: "error",
            message: error instanceof Error ? error.message : "The inbox could not be loaded.",
          });
        }
      });
    return () => {
      live = false;
    };
  }, []);

  useEffect(load, [load]);

  const retry = useCallback(() => {
    setState({ kind: "loading" });
    load();
  }, [load]);

  return { state, retry };
}
