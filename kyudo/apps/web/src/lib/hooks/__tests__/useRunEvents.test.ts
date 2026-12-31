import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRunEvents } from "@/lib/hooks/useRunEvents";
import { demoRunEvents } from "@/mocks/runEvents";

describe("useRunEvents in mock mode", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv("NEXT_PUBLIC_DEMO_MOCKS", "1");
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("replays the demo run one event at a time and ends as done", () => {
    const { result } = renderHook(() => useRunEvents("run-mock-4", { stepMs: 100 }));
    expect(result.current.status).toBe("connecting");
    act(() => vi.advanceTimersByTime(100));
    expect(result.current.events).toHaveLength(1);
    expect(result.current.events[0].run_id).toBe("run-mock-4");
    expect(result.current.status).toBe("live");
    act(() => vi.advanceTimersByTime(100 * demoRunEvents.length));
    expect(result.current.events.map((e) => e.message)).toEqual(demoRunEvents.map((e) => e.message));
    expect(result.current.status).toBe("done");
  });
});

class FakeEventSource {
  static last: FakeEventSource;
  static readonly CLOSED = 2;
  readyState = 0;
  closed = false;
  listeners: Record<string, ((e: MessageEvent) => void)[]> = {};
  onerror: (() => void) | null = null;
  constructor(readonly url: string) {
    FakeEventSource.last = this;
  }
  addEventListener(type: string, fn: (e: MessageEvent) => void) {
    (this.listeners[type] ??= []).push(fn);
  }
  emit(type: string, data: unknown) {
    this.listeners[type]?.forEach((fn) => fn(new MessageEvent(type, { data: JSON.stringify(data) })));
  }
  close() {
    this.closed = true;
    this.readyState = 2;
  }
}

describe("useRunEvents against the server", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MOCKS", "0");
    vi.stubGlobal("EventSource", FakeEventSource);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("listens to the run's event stream and closes it when the run ends", () => {
    const { result } = renderHook(() => useRunEvents("run-42"));
    const source = FakeEventSource.last;
    expect(source.url).toBe("/api/runs/run-42/events");
    act(() => source.emit("run_event", { ...demoRunEvents[0], run_id: "run-42" }));
    expect(result.current.events).toHaveLength(1);
    expect(result.current.status).toBe("live");
    act(() => source.emit("end", {}));
    expect(result.current.status).toBe("done");
    expect(source.closed).toBe(true);
  });

  it("explains when the stream stops for good", () => {
    const { result } = renderHook(() => useRunEvents("run-42"));
    const source = FakeEventSource.last;
    act(() => {
      source.readyState = FakeEventSource.CLOSED;
      source.onerror?.();
    });
    expect(result.current.status).toBe("error");
    expect(result.current.error).toBe("Live updates stopped. Reload the page to see the latest state.");
  });

  it("closes the stream when the page is left", () => {
    const { unmount } = renderHook(() => useRunEvents("run-42"));
    unmount();
    expect(FakeEventSource.last.closed).toBe(true);
  });
});
