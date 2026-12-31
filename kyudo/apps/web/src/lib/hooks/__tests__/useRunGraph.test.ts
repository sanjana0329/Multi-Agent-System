import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GraphElements } from "@/lib/contracts";
import { RUN_GRAPH_REFRESH_MS, useRunGraph } from "@/lib/hooks/useRunGraph";

/** A graph with `facts` facts from GitLab, as the API sends it while agents work. */
function graphWith(facts: number): GraphElements {
  const ids = Array.from({ length: facts }, (_, index) => `gitlab-issue-${14 + index}`);
  return {
    nodes: [
      ...ids.map((id) => ({
        id,
        label: `#${id.slice(-2)} Fix SSE reconnect`,
        kind: "fact" as const,
        agent: "project" as const,
      })),
      { id: "src-gitlab.example.org", label: "gitlab.example.org", kind: "source" as const },
    ],
    edges: ids.map((id) => ({ id: `e-${id}`, source: id, target: "src-gitlab.example.org", label: "wasDerivedFrom" })),
  };
}

function serverAnswers(...graphs: GraphElements[]): ReturnType<typeof vi.fn> {
  const fetchSpy = vi.fn();
  for (const graph of graphs) fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify(graph), { status: 200 }));
  fetchSpy.mockResolvedValue(new Response(JSON.stringify(graphs.at(-1)), { status: 200 }));
  return fetchSpy;
}

const facts = (graph: GraphElements | null): number => graph?.nodes.filter((node) => node.kind === "fact").length ?? 0;

describe("useRunGraph", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("grows while the run is working: new facts appear without a reload", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.stubEnv("NEXT_PUBLIC_DEMO_MOCKS", "0");
    vi.stubGlobal("fetch", serverAnswers(graphWith(1), graphWith(3)));

    const { result } = renderHook(() => useRunGraph("run-7", true));
    await waitFor(() => expect(facts(result.current.elements)).toBe(1));
    await vi.advanceTimersByTimeAsync(RUN_GRAPH_REFRESH_MS);

    await waitFor(() => expect(facts(result.current.elements)).toBe(3));
    expect(result.current.status).toBe("ready");
  });

  it("loads once for a finished run", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.stubEnv("NEXT_PUBLIC_DEMO_MOCKS", "0");
    const fetchSpy = serverAnswers(graphWith(2));
    vi.stubGlobal("fetch", fetchSpy);

    const { result } = renderHook(() => useRunGraph("run-7", false));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    await vi.advanceTimersByTimeAsync(RUN_GRAPH_REFRESH_MS * 3);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0][0]).toBe("/api/runs/run-7/graph");
  });

  it("keeps the facts it has when one reload fails, and says why", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.stubEnv("NEXT_PUBLIC_DEMO_MOCKS", "0");
    const down = { detail: "The knowledge graph is not reachable right now. Please try again in a minute." };
    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(graphWith(2)), { status: 200 }))
      .mockResolvedValue(new Response(JSON.stringify(down), { status: 503 }));
    vi.stubGlobal("fetch", fetchSpy);

    const { result } = renderHook(() => useRunGraph("run-7", true));
    await waitFor(() => expect(facts(result.current.elements)).toBe(2));
    await vi.advanceTimersByTimeAsync(RUN_GRAPH_REFRESH_MS);

    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(facts(result.current.elements)).toBe(2);
    expect(result.current.error).toBe(down.detail);
  });
});
