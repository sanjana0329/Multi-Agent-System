import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useProvenance } from "@/lib/hooks/useProvenance";
import { DEMO_RUN_ID } from "@/mocks/runs";
import { provenanceForItem } from "@/mocks/provenance";

describe("useProvenance", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("loads nothing while no line is open", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const { result } = renderHook(() => useProvenance(DEMO_RUN_ID, null));
    expect(result.current).toEqual({ provenance: [], status: "idle", error: null });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("loads the sources of the open line (mock mode: the demo provenance)", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MOCKS", "1");
    const { result } = renderHook(() => useProvenance(DEMO_RUN_ID, "a1"));
    expect(result.current.status).toBe("loading");
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.provenance).toEqual(provenanceForItem("a1"));
    expect(result.current.provenance.length).toBeGreaterThan(0);
  });

  it("asks the API for this run and line and shows its plain-language error", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MOCKS", "0");
    const fetchSpy = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ detail: "The knowledge graph is not reachable right now." }), {
        status: 503,
      }),
    );
    vi.stubGlobal("fetch", fetchSpy);
    const { result } = renderHook(() => useProvenance("run-7", "e1"));
    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(fetchSpy.mock.calls[0][0]).toBe("/api/runs/run-7/provenance/e1");
    expect(result.current.error).toBe("The knowledge graph is not reachable right now.");
  });

  it("starts loading again when another line is opened", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MOCKS", "1");
    const { result, rerender } = renderHook(({ itemId }) => useProvenance(DEMO_RUN_ID, itemId), {
      initialProps: { itemId: "a1" as string | null },
    });
    await waitFor(() => expect(result.current.status).toBe("ready"));
    rerender({ itemId: "e1" });
    expect(result.current.status).toBe("loading");
    await waitFor(() => expect(result.current.provenance).toEqual(provenanceForItem("e1")));
  });
});
