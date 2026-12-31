import type * as SessionModule from "@/lib/session";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  getCurrentUser,
  getDraft,
  getGraph,
  getFactProvenance,
  getLlmPanel,
  getProvenance,
  getRun,
  listPeople,
  listRuns,
  startRun,
  submitDecision,
  submitQrItem,
  getQrStatus,
  resetMockState,
  signIn,
  signOut,
} from "@/lib/api";
import { redirectToSignIn } from "@/lib/session";

vi.mock("@/lib/session", async (original) => ({
  ...(await original<typeof SessionModule>()),
  redirectToSignIn: vi.fn(),
}));

const DEMO_USER = { email: "demo@example.org", display_name: "Demo professor", group_name: "Demo research group" };

function answer(status: number, body: unknown = null): ReturnType<typeof vi.fn> {
  return vi.fn().mockResolvedValue(new Response(body === null ? null : JSON.stringify(body), { status }));
}

describe("api in mock mode", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MOCKS", "1");
    resetMockState();
  });
  afterEach(() => vi.unstubAllEnvs());

  it("starts a run and lists the demo runs, newest first", async () => {
    const { id } = await startRun("Prepare Thursday's group meeting");
    const runs = await listRuns();
    expect(runs[0].id).toBe(id);
    expect(runs[0].goal).toBe("Prepare Thursday's group meeting");
  });

  it("has the demo professor signed in, always", async () => {
    await expect(getCurrentUser()).resolves.toEqual(DEMO_USER);
    await expect(signIn("anyone@example.org", "anything")).resolves.toEqual(DEMO_USER);
    await expect(signOut()).resolves.toBeUndefined();
  });

  it("returns the run with its plan", async () => {
    const detail = await getRun("run-demo-001");
    expect(detail.plan?.tasks.length).toBe(6);
  });

  it("returns the draft with one removed item", async () => {
    const draft = await getDraft("run-demo-001");
    expect(draft.agenda).toHaveLength(5);
    expect(draft.removed[0].reason).toBe("No source for: room booking");
  });

  it("returns provenance for every fact behind an agenda item", async () => {
    const proofs = await getProvenance("run-demo-001", "a1");
    expect(proofs.map((p) => p.fact_id)).toEqual(["gitlab-issue-14", "minutes-action-1"]);
  });

  it("returns 12 facts in the knowledge graph", async () => {
    const graph = await getGraph("run-demo-001");
    expect(graph.nodes.filter((n) => n.kind === "fact")).toHaveLength(12);
  });

  it("lists approved and rejected ids after a decision", async () => {
    const result = await submitDecision("run-demo-001", [
      { id: "e1", decision: "approve" },
      { id: "e2", decision: "edit", text: "Hi Anna, short reminder." },
      { id: "a5", decision: "reject" },
    ]);
    expect(result).toEqual({ approved: ["e1", "e2"], rejected: ["a5"] });
  });

  it("accepts five audience items and refuses the sixth", async () => {
    for (let i = 1; i <= 5; i++) {
      expect((await submitQrItem(`Question number ${i} about provenance`)).accepted).toBe(true);
    }
    const sixth = await submitQrItem("One more question about provenance");
    expect(sixth).toEqual({ accepted: false, reason: "Thanks – the board is full for this demo.", remaining: 0 });
  });

  it("shows the demo run's LLM calls behind the scenes, with names already replaced", async () => {
    const panel = await getLlmPanel("run-demo-001");
    expect(panel.calls.map((call) => call.task)).toEqual([
      "Planning the goal",
      "Writing the agenda",
      "Drafting the e-mails",
    ]);
    expect(panel.calls.every((call) => !/Anna Müller|Clara Weber/.test(call.request_preview ?? ""))).toBe(true);
  });

  it("answers Why? for one fact chosen in the graph with its source, and 404 for an unknown fact", async () => {
    const proof = await getFactProvenance("run-demo-001", "gitlab-issue-14");
    expect(proof.fact_id).toBe("gitlab-issue-14");
    expect(proof.source_url).toMatch(/^https:\/\//);
    await expect(getFactProvenance("run-demo-001", "gitlab-issue-99")).rejects.toMatchObject({ status: 404 });
  });

  it("tells the projector poster how many audience places are left", async () => {
    await expect(getQrStatus()).resolves.toEqual({ open: true, remaining: 5 });
    await submitQrItem("Question about provenance badges");
    await expect(getQrStatus()).resolves.toEqual({ open: true, remaining: 4 });
  });
});

describe("api against the server", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MOCKS", "0");
    vi.mocked(redirectToSignIn).mockClear();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("reads the LLM panel of a run from /api/runs/<id>/llm", async () => {
    const panel = {
      run_id: "run-7",
      calls: [],
      saia_used_last_minute: 0,
      saia_limit_per_minute: 10,
      vsr_open_now: false,
    };
    const fetchMock = answer(200, panel);
    vi.stubGlobal("fetch", fetchMock);
    await expect(getLlmPanel("run-7")).resolves.toEqual(panel);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/runs/run-7/llm");
  });

  it("asks the server for the source of one fact, dots in the id included", async () => {
    const fetchMock = answer(200, {});
    vi.stubGlobal("fetch", fetchMock);
    await getFactProvenance("run-7", "arxiv-2412.01234v1");
    expect(fetchMock.mock.calls[0][0]).toBe("/api/runs/run-7/facts/arxiv-2412.01234v1/provenance");
  });

  it("reads the QR status from /api/qr/status", async () => {
    const fetchMock = answer(200, { open: true, remaining: 2 });
    vi.stubGlobal("fetch", fetchMock);
    await expect(getQrStatus()).resolves.toEqual({ open: true, remaining: 2 });
    expect(fetchMock.mock.calls[0][0]).toBe("/api/qr/status");
  });

  it("posts the goal to /api/runs", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: "run-42" }), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(startRun("Prepare Thursday's group meeting")).resolves.toEqual({ id: "run-42" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/runs");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ goal: "Prepare Thursday's group meeting" });
  });

  it("turns a server error into an ApiError with the server's message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail: "The goal is empty." }), { status: 422 })),
    );
    const error = await startRun("").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(422);
    expect((error as ApiError).message).toBe("The goal is empty.");
  });

  it("signs in with a JSON post and says who is in", async () => {
    const fetchMock = answer(200, DEMO_USER);
    vi.stubGlobal("fetch", fetchMock);
    await expect(signIn("demo@example.org", "correct horse")).resolves.toEqual(DEMO_USER);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/auth/login");
    expect(JSON.parse(init.body)).toEqual({ email: "demo@example.org", password: "correct horse" });
    expect(init.credentials).toBe("same-origin");
  });

  it("shows a wrong password as the server says it, without leaving the sign-in page", async () => {
    vi.stubGlobal("fetch", answer(401, { detail: "This e-mail and password do not match." }));
    await expect(signIn("demo@example.org", "guess")).rejects.toThrow("This e-mail and password do not match.");
    expect(redirectToSignIn).not.toHaveBeenCalled();
  });

  it("sends the person to sign in when a session has ended", async () => {
    vi.stubGlobal("fetch", answer(401, { detail: "Please sign in to use Kyudo." }));
    await expect(listRuns()).rejects.toThrow("Please sign in to use Kyudo.");
    expect(redirectToSignIn).toHaveBeenCalledOnce();
  });

  it("knows nobody is signed in without redirecting", async () => {
    vi.stubGlobal("fetch", answer(401, { detail: "Please sign in to use Kyudo." }));
    await expect(getCurrentUser()).resolves.toBeNull();
    expect(redirectToSignIn).not.toHaveBeenCalled();
  });

  it("reads the group's people from /api/people", async () => {
    const fetchMock = answer(200, []);
    vi.stubGlobal("fetch", fetchMock);
    await expect(listPeople()).resolves.toEqual([]);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/people");
  });

  it("signs out with a post and an empty answer", async () => {
    const fetchMock = answer(204);
    vi.stubGlobal("fetch", fetchMock);
    await expect(signOut()).resolves.toBeUndefined();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/auth/logout");
    expect(fetchMock.mock.calls[0][1].method).toBe("POST");
  });

  it("explains a network failure in plain words", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(listRuns()).rejects.toThrow("Kyudo's server is not reachable. Check your connection and try again.");
  });
});
