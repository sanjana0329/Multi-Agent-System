import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePacedEvents } from "@/lib/hooks/usePacedEvents";
import type { RunEvent } from "@/lib/contracts";

function events(count: number): RunEvent[] {
  return Array.from({ length: count }, (_, index) => ({
    run_id: "run-1",
    agent: "research",
    status: "working",
    message: `Step ${index + 1}`,
    at: "2026-12-14T09:13:00+01:00",
    finding_count: 0,
  }));
}

/** Let time pass in small steps, as it does in the browser (each step lets React re-render). */
function wait(ms: number): void {
  for (let passed = 0; passed < ms; passed += 20) act(() => vi.advanceTimersByTime(20));
}

describe("usePacedEvents", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("shows a live run's events one at a time, so a fast engine can still be followed", () => {
    const all = events(5);
    const { result } = renderHook(() => usePacedEvents(all, true, 400));

    act(() => vi.advanceTimersByTime(0));
    expect(result.current).toHaveLength(1);
    wait(400);
    expect(result.current).toHaveLength(2);
    wait(1200);
    expect(result.current.map((event) => event.message)).toEqual(all.map((event) => event.message));
  });

  it("catches up when far behind, so the page never lags more than a few seconds", () => {
    const { result } = renderHook(() => usePacedEvents(events(40), true, 400));

    wait(8000);
    expect(result.current).toHaveLength(40);
  });

  it("shows a run that was already finished when the page opened at once", () => {
    const { result } = renderHook(() => usePacedEvents(events(12), false, 400));

    expect(result.current).toHaveLength(12);
  });

  it("keeps up with new events that arrive while it is pacing", () => {
    const { result, rerender } = renderHook(({ list }) => usePacedEvents(list, true, 400), {
      initialProps: { list: events(2) },
    });
    wait(500);
    expect(result.current).toHaveLength(2);

    rerender({ list: events(3) });
    wait(500);
    expect(result.current).toHaveLength(3);
  });
});
