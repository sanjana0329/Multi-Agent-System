/**
 * The only door from the screens to data. Components never call `fetch` themselves.
 * With NEXT_PUBLIC_DEMO_MOCKS=1 every function answers from `src/mocks/` (no backend needed);
 * otherwise it calls the Kyudo API under `/api`.
 */
import type {
  CurrentUser,
  Decision,
  DecisionResult,
  Draft,
  GraphElements,
  LlmPanel,
  Person,
  Provenance,
  QrItemResult,
  QrStatus,
  RunDetail,
  RunSummary,
} from "@/lib/contracts";
import { demoDraft } from "@/mocks/draft";
import { demoGraphElements } from "@/mocks/graphElements";
import { demoLlmPanel } from "@/mocks/llmPanel";
import { demoProvenance, provenanceForItem } from "@/mocks/provenance";
import { DEMO_GOAL, DEMO_RUN_ID, demoPlan, demoRuns } from "@/mocks/runs";
import { pastRuns } from "@/mocks/pastRuns";
import { demoPeople } from "@/mocks/people";
import { demoUser } from "@/mocks/user";
import { redirectToSignIn } from "@/lib/session";

/** An API call failed; `message` is plain language and safe to show. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** True when the app runs on mock data (demo without backend, tests). */
export function isMockMode(): boolean {
  return process.env.NEXT_PUBLIC_DEMO_MOCKS === "1";
}

/* ------------------------------------------------------------------ server */

const UNREACHABLE = "Kyudo's server is not reachable. Check your connection and try again.";

async function request<T>(path: string, init?: { method: "POST"; body: unknown }): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: init?.method ?? "GET",
      headers: init ? { "Content-Type": "application/json" } : undefined,
      body: init ? JSON.stringify(init.body) : undefined,
      credentials: "same-origin",
    });
  } catch {
    throw new ApiError(UNREACHABLE, 0);
  }
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    // An ended session sends the person to sign in; the sign-in calls answer for themselves.
    if (response.status === 401 && !path.startsWith("/auth/")) redirectToSignIn();
    throw new ApiError(errorMessage(data, response.status), response.status);
  }
  return data as T;
}

/** FastAPI sends `detail` as a string or as a list of validation errors. */
function errorMessage(data: unknown, status: number): string {
  const detail = (data as { detail?: unknown } | null)?.detail;
  if (typeof detail === "string" && detail) return detail;
  if (Array.isArray(detail) && typeof detail[0]?.msg === "string") return detail[0].msg;
  return `Something went wrong (HTTP ${status}). Please try again.`;
}

/* -------------------------------------------------------------------- mock */

const QR_LIMIT = 5;
const QR_FULL = "Thanks – the board is full for this demo.";
let mockRuns: RunSummary[] = [];
let mockQrAccepted = 0;

/** Restore mock data to its initial state (used by tests). */
export function resetMockState(): void {
  mockRuns = [...demoRuns];
  mockQrAccepted = 0;
}
resetMockState();

/** A short pause so loading states are visible in the demo; none in tests. */
function pause(): Promise<void> {
  const ms = process.env.NODE_ENV === "test" ? 0 : 250;
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function mockRun(id: string): RunSummary {
  return mockRuns.find((r) => r.id === id) ?? { ...demoRuns[0], id };
}

/* ------------------------------------------------------------------ public */

/** Who is signed in, or null when nobody is (never redirects: the sign-in page asks this too). */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  if (isMockMode()) return demoUser;
  try {
    return await request<CurrentUser>("/auth/me");
  } catch (error: unknown) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

/** Sign in with e-mail and password; the API sets the session cookie. */
export async function signIn(email: string, password: string): Promise<CurrentUser> {
  if (!isMockMode()) return request("/auth/login", { method: "POST", body: { email, password } });
  await pause();
  return demoUser;
}

/** End the session on the server and remove its cookie. */
export async function signOut(): Promise<void> {
  if (!isMockMode()) await request<null>("/auth/logout", { method: "POST", body: {} });
}

/** Start a run for a goal; resolves to the new run id. */
export async function startRun(goal: string): Promise<{ id: string }> {
  if (!isMockMode()) return request("/runs", { method: "POST", body: { goal } });
  await pause();
  const id = goal.trim() === DEMO_GOAL ? DEMO_RUN_ID : `run-mock-${mockRuns.length + 1}`;
  mockRuns = [
    { id, goal: goal.trim(), status: "running", created_at: new Date().toISOString() },
    ...mockRuns.filter((r) => r.id !== id),
  ];
  return { id };
}

/** Recent runs, newest first. */
export async function listRuns(): Promise<RunSummary[]> {
  if (!isMockMode()) return request("/runs");
  await pause();
  return [...mockRuns];
}

/** One run with its plan. */
export async function getRun(runId: string): Promise<RunDetail> {
  if (!isMockMode()) return request(`/runs/${encodeURIComponent(runId)}`);
  await pause();
  const run = mockRun(runId);
  const past = pastRuns[runId];
  return { run, plan: past ? past.plan : { ...demoPlan, goal: run.goal } };
}

/** The draft waiting for approval. */
export async function getDraft(runId: string): Promise<Draft> {
  if (!isMockMode()) return request(`/runs/${encodeURIComponent(runId)}/draft`);
  await pause();
  const past = pastRuns[runId];
  if (past && !past.draft) throw new ApiError("This run stopped before it drafted anything.", 404);
  return past?.draft ?? { ...demoDraft, run_id: runId };
}

/** Send the human's decisions; nothing is sent without one. */
export async function submitDecision(runId: string, decisions: Decision[]): Promise<DecisionResult> {
  if (!isMockMode()) {
    return request(`/runs/${encodeURIComponent(runId)}/decisions`, { method: "POST", body: { decisions } });
  }
  await pause();
  return {
    approved: decisions.filter((d) => d.decision !== "reject").map((d) => d.id),
    rejected: decisions.filter((d) => d.decision === "reject").map((d) => d.id),
  };
}

/** The people of the signed-in group (for `personName`: ids and addresses become names). */
export async function listPeople(): Promise<Person[]> {
  if (!isMockMode()) return request("/people");
  await pause();
  return [...demoPeople];
}

/** Where every fact behind one agenda item or e-mail came from ("Why?"). */
export async function getProvenance(runId: string, itemId: string): Promise<Provenance[]> {
  if (!isMockMode()) {
    return request(`/runs/${encodeURIComponent(runId)}/provenance/${encodeURIComponent(itemId)}`);
  }
  await pause();
  return provenanceForItem(itemId);
}

/** Submit one audience item from the QR page. */
export async function submitQrItem(text: string): Promise<QrItemResult> {
  if (!isMockMode()) return request("/qr/items", { method: "POST", body: { text } });
  await pause();
  const remaining = QR_LIMIT - mockQrAccepted;
  if (remaining <= 0) return { accepted: false, reason: QR_FULL, remaining: 0 };
  const clean = text.trim().replace(/\s+/g, " ");
  if (clean.length < 5 || clean.length > 140) {
    return { accepted: false, reason: "Please write between 5 and 140 characters.", remaining };
  }
  mockQrAccepted += 1;
  return { accepted: true, reason: null, remaining: remaining - 1 };
}

/** Whether the QR intake is open and how many audience places are left (projector poster). */
export async function getQrStatus(): Promise<QrStatus> {
  if (!isMockMode()) return request("/qr/status");
  await pause();
  return { open: true, remaining: Math.max(QR_LIMIT - mockQrAccepted, 0) };
}

/** Behind the scenes: the run's LLM calls (requests already pseudonymised) and the limits. */
export async function getLlmPanel(runId: string): Promise<LlmPanel> {
  if (!isMockMode()) return request(`/runs/${encodeURIComponent(runId)}/llm`);
  await pause();
  return { ...demoLlmPanel, run_id: runId };
}

/** Facts and sources of one run for the knowledge-graph view. */
export async function getGraph(runId: string): Promise<GraphElements> {
  if (!isMockMode()) return request(`/runs/${encodeURIComponent(runId)}/graph`);
  await pause();
  return pastRuns[runId]?.graph ?? demoGraphElements;
}

/** "Why?" for one fact chosen in the knowledge graph: where it came from (works mid-run). */
export async function getFactProvenance(runId: string, factId: string): Promise<Provenance> {
  if (!isMockMode()) {
    return request(`/runs/${encodeURIComponent(runId)}/facts/${encodeURIComponent(factId)}/provenance`);
  }
  await pause();
  const proof = demoProvenance[factId];
  if (proof === undefined) throw new ApiError(`There is no fact ${factId} in this run.`, 404);
  return proof;
}

/** URL of the server-sent event stream for one run. */
export function runEventsUrl(runId: string): string {
  return `/api/runs/${encodeURIComponent(runId)}/events`;
}
