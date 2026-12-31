"use client";

/**
 * A live run's events at a pace people can follow. Against fixture data the engine reads every
 * source in well under a second, so the reading windows would flash past; this shows the events
 * one at a time, at most one per step, and only for a run that was still going when the page
 * opened. Nothing is invented or reordered: every event is the engine's own, just revealed in
 * turn. Far behind, it speeds up, so the page never lags more than a few seconds.
 */
import { useEffect, useState } from "react";
import type { RunEvent } from "@/lib/contracts";

/** Waiting events beyond which the page catches up faster. */
const FAR_BEHIND = 10;
const CATCH_UP_MS = 120;

/** The events to show now: all of them for a finished run, else revealed one per `stepMs`. */
export function usePacedEvents(events: RunEvent[], pace: boolean, stepMs = 400): RunEvent[] {
  const [shown, setShown] = useState(0);
  const waiting = events.length - shown;

  useEffect(() => {
    if (!pace || waiting <= 0) return;
    const delay = shown === 0 ? 0 : waiting > FAR_BEHIND ? CATCH_UP_MS : stepMs;
    const timer = setTimeout(() => setShown((count) => count + 1), delay);
    return () => clearTimeout(timer);
  }, [pace, shown, waiting, stepMs]);

  return pace ? events.slice(0, Math.min(shown, events.length)) : events;
}
