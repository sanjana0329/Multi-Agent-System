import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LlmPanel } from "@/lib/contracts";
import { LLM_PANEL_REFRESH_MS, useLlmPanel } from "@/lib/hooks/useLlmPanel";

function panelWith(calls: number): LlmPanel {
  const call = {
    task: "Writing the agenda",
    agent: "meeting" as const,
    endpoint: "saia" as const,
    model: "qwen3.5-397b-a17b",
    ok: true,
    attempts: 1,
    latency_ms: 2140,
    at: "2026-12-14T09:30:20+00:00",
  };
  return {
    run_id: "run-7",
    calls: Array.from({ length: calls }, () => call),
    saia_used_last_minute: calls,
    saia_limit_per_minute: 10,
    vsr_open_now: false,
  };
}

function serverAnswers(...panels: LlmPanel[]): ReturnType<typeof vi.fn> {
  const fetchSpy = vi.fn();
  for (const panel of panels) fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify(panel), { status: 200 }));
  fetchSpy.mockResolvedValue(new Response(JSON.stringify(panels.at(-1)), { status: 200 }));
  return fetchSpy;
}

describe("useLlmPanel", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("reloads every few seconds while the run is working, so new calls appear live", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.stubEnv("NEXT_PUBLIC_DEMO_MOCKS", "0");
    vi.stubGlobal("fetch", serverAnswers(panelWith(1), panelWith(2)));

    const { result } = renderHook(() => useLlmPanel("run-7", true));
    await waitFor(() => expect(result.current.panel?.calls).toHaveLength(1));
    await vi.advanceTimersByTimeAsync(LLM_PANEL_REFRESH_MS);

    await waitFor(() => expect(result.current.panel?.calls).toHaveLength(2));
    expect(result.current.status).toBe("ready");
  });

  it("loads once and stops asking when the run is no longer working", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.stubEnv("NEXT_PUBLIC_DEMO_MOCKS", "0");
    const fetchSpy = serverAnswers(panelWith(3));
    vi.stubGlobal("fetch", fetchSpy);

    const { result } = renderHook(() => useLlmPanel("run-7", false));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    await vi.advanceTimersByTimeAsync(LLM_PANEL_REFRESH_MS * 3);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0][0]).toBe("/api/runs/run-7/llm");
  });

  it("says so in plain words when the calls cannot be loaded", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MOCKS", "0");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));

    const { result } = renderHook(() => useLlmPanel("run-7", false));

    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.error).toMatch(/not reachable/); // api.ts's plain message, shown as it is
  });
});
