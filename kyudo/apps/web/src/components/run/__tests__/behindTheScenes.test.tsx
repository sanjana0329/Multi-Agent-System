import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { BehindTheScenes } from "@/components/run/BehindTheScenes";
import type { LlmCallView, LlmPanel } from "@/lib/contracts";
import { demoLlmPanel } from "@/mocks/llmPanel";

const agendaCall: LlmCallView = {
  task: "Writing the agenda",
  agent: "meeting",
  endpoint: "saia",
  model: "qwen3.5-397b-a17b",
  ok: true,
  attempts: 1,
  latency_ms: 2140,
  at: "2026-12-14T09:30:20+00:00",
  request_preview: 'Facts:\n{"id": "minutes-action-2", "title": "P3: send the abstract draft to P1"}',
};

function panel(overrides: Partial<LlmPanel> = {}): LlmPanel {
  return {
    run_id: "run-demo-001",
    calls: [agendaCall],
    saia_used_last_minute: 3,
    saia_limit_per_minute: 10,
    vsr_window: "21:30-23:30",
    vsr_open_now: false,
    ...overrides,
  };
}

function ready(value: LlmPanel): Parameters<typeof BehindTheScenes>[0] {
  return { state: { panel: value, status: "ready", error: null } };
}

describe("behind the scenes", () => {
  it("names each call by what it was for, the agent that asked and the server that answered", () => {
    render(<BehindTheScenes {...ready(panel())} />);

    const calls = within(screen.getByRole("list", { name: "LLM calls" })).getAllByRole("listitem");
    expect(calls).toHaveLength(1);
    expect(within(calls[0]).getByText("Writing the agenda")).toBeVisible();
    expect(within(calls[0]).getByText("Meeting · 2.1 s")).toBeVisible();
  });

  it("shows the request exactly as it left Kyudo, names already replaced, only when asked", async () => {
    const user = userEvent.setup();
    render(<BehindTheScenes {...ready(panel())} />);

    const show = screen.getByRole("button", { name: "Show what was sent for: Writing the agenda" });
    expect(show).toHaveAttribute("aria-expanded", "false");
    await user.click(show);

    expect(show).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/P3: send the abstract draft to P1/)).toBeVisible();
  });

  it("shows how much of SAIA's budget is used, and the VSR card names the server without hours", () => {
    const { rerender } = render(<BehindTheScenes {...ready(panel())} />);
    expect(screen.getByRole("meter", { name: "SAIA requests this minute" })).toHaveAttribute("aria-valuenow", "3");
    expect(screen.getByRole("meter", { name: "SAIA requests this minute" })).toHaveTextContent("(3 of 10 this minute)");
    expect(screen.getByText("SAIA (GWDG)")).toBeVisible();
    expect(screen.getByText("VSR server (TU Chemnitz)")).toBeVisible();
    expect(screen.queryByText(/Closed now|Open now/)).not.toBeInTheDocument();

    rerender(<BehindTheScenes {...ready(panel({ vsr_open_now: true }))} />);
    expect(screen.queryByText(/Open now|21:30/)).not.toBeInTheDocument();
  });

  it("says plainly when a call got no answer and how often Kyudo tried", () => {
    const failed: LlmCallView = { ...agendaCall, ok: false, attempts: 4, latency_ms: 30500 };
    render(<BehindTheScenes {...ready(panel({ calls: [failed] }))} />);

    expect(screen.getByText("No answer after 4 tries · the run went on without it")).toBeVisible();
  });

  it("says which server answered instead when the VSR server failed, with one try in the singular", () => {
    const vsrFailed: LlmCallView = { ...agendaCall, endpoint: "vsr", ok: false, attempts: 1, latency_ms: 540 };
    render(<BehindTheScenes {...ready(panel({ calls: [vsrFailed, agendaCall] }))} />);

    expect(screen.getByText("No answer after 1 try · SAIA (GWDG) answered instead")).toBeVisible();
  });

  it("has a calm empty, loading and error state", () => {
    const { rerender } = render(<BehindTheScenes {...ready(panel({ calls: [] }))} />);
    expect(screen.getByText("No LLM call yet. The Coordinator asks first.")).toBeVisible();

    rerender(<BehindTheScenes state={{ panel: null, status: "loading", error: null }} />);
    expect(screen.getByText("Loading the LLM calls")).toBeInTheDocument();

    rerender(
      <BehindTheScenes
        state={{ panel: null, status: "error", error: "The LLM calls could not be loaded right now." }}
      />,
    );
    expect(screen.getByText("The LLM calls could not be loaded right now.")).toBeVisible();
  });

  it("the demo panel never contains a real name", () => {
    const sent = demoLlmPanel.calls.map((call) => call.request_preview ?? "").join("\n");
    for (const name of ["Clara Weber", "Jonas Becker", "Anna Müller", "Lena Schmidt", "Khushal Senghani"]) {
      expect(sent).not.toContain(name);
    }
  });
});
