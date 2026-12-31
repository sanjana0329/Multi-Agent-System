"use client";

/** Shared by the run view's live panels: load once, and again every few seconds while the run works. */
import { useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api";

export interface PolledState<T> {
  /** The latest answer; kept while a later reload fails. */
  data: T | null;
  status: "loading" | "ready" | "error";
  /** Plain-language reason when loading failed, safe to show as it is. */
  error: string | null;
}

export interface PollOptions {
  /** What is loaded, e.g. the run id: a new key starts again from "loading". */
  key: string;
  /** True while the run works: ask again every `refreshMs`. False: load once. */
  live: boolean;
  refreshMs: number;
  /** Shown when the failure has no message of its own. */
  failed: string;
}

/** Calls `load` now and, while `live`, again `refreshMs` after each answer (never two at once). */
export function usePolled<T>(load: () => Promise<T>, options: PollOptions): PolledState<T> {
  const { key, live, refreshMs, failed } = options;
  const [loaded, setLoaded] = useState<{ key: string; state: PolledState<T> } | null>(null);
  const loadRef = useRef(load);

  useEffect(() => {
    loadRef.current = load;
  }, [load]);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;

    function ask(): void {
      loadRef
        .current()
        .then((data) => {
          if (active) setLoaded({ key, state: { data, status: "ready", error: null } });
        })
        .catch((error: unknown) => {
          if (!active) return;
          const message = error instanceof ApiError ? error.message : failed;
          setLoaded((last) => ({
            key,
            state: { data: last?.key === key ? last.state.data : null, status: "error", error: message },
          }));
        })
        .finally(() => {
          if (active && live) timer = setTimeout(ask, refreshMs);
        });
    }

    ask();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [key, live, refreshMs, failed]);

  // An answer for an earlier key (another run) never shows for the one open now.
  return loaded?.key === key ? loaded.state : { data: null, status: "loading", error: null };
}
