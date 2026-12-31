"use client";

/**
 * Live progress of one run. Against the server it listens to the run's server-sent
 * event stream (`run_event` messages, then `end`); in mock mode it replays the demo run.
 */
import { useEffect, useState } from "react";
import { isMockMode, runEventsUrl } from "@/lib/api";
import type { RunEvent } from "@/lib/contracts";
import { demoRunEvents } from "@/mocks/runEvents";

export type StreamStatus = "connecting" | "live" | "done" | "error";

export interface RunEventsState {
  /** Events so far, oldest first. */
  events: RunEvent[];
  /** Connection state of the stream. */
  status: StreamStatus;
  /** Plain-language message when status is "error". */
  error: string | null;
}

const STOPPED = "Live updates stopped. Reload the page to see the latest state.";

interface Tracked extends RunEventsState {
  runId: string;
}

const initial = (runId: string): Tracked => ({ runId, events: [], status: "connecting", error: null });

/** Subscribe to a run's events; `stepMs` sets the mock replay speed. */
export function useRunEvents(runId: string, options: { stepMs?: number } = {}): RunEventsState {
  const stepMs = options.stepMs ?? 700;
  const [state, setState] = useState<Tracked>(() => initial(runId));

  useEffect(() => {
    const append = (event: RunEvent) =>
      setState((s) => {
        const base = s.runId === runId ? s : initial(runId);
        return { ...base, events: [...base.events, event], status: "live" };
      });
    const finish = (status: "done" | "error", error: string | null = null) =>
      setState((s) => ({ ...(s.runId === runId ? s : initial(runId)), status, error }));

    if (isMockMode()) {
      let index = 0;
      const timer = setInterval(() => {
        if (index < demoRunEvents.length) {
          append({ ...demoRunEvents[index], run_id: runId });
          index += 1;
        }
        if (index >= demoRunEvents.length) {
          clearInterval(timer);
          finish("done");
        }
      }, stepMs);
      return () => clearInterval(timer);
    }

    const source = new EventSource(runEventsUrl(runId));
    source.addEventListener("run_event", (message) => append(JSON.parse(message.data) as RunEvent));
    source.addEventListener("end", () => {
      source.close();
      finish("done");
    });
    source.onerror = () => {
      // EventSource reconnects by itself; only a closed stream is final.
      if (source.readyState === EventSource.CLOSED) finish("error", STOPPED);
    };
    return () => source.close();
  }, [runId, stepMs]);

  const current = state.runId === runId ? state : initial(runId);
  return { events: current.events, status: current.status, error: current.error };
}
