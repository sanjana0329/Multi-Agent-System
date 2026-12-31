import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MemoryPage from "@/app/memory/[id]/page";

vi.mock("next/navigation", () => ({ useParams: () => ({ id: "run-demo-001" }) }));
vi.mock("@/lib/hooks/useRunGraph", async () => {
  const { demoGraphElements } = await import("@/mocks/graphElements");
  return { useRunGraph: () => ({ elements: demoGraphElements, status: "ready", error: null }) };
});

describe("the shared memory page", () => {
  // The replay jumps to the end for someone who prefers less motion.
  beforeEach(() => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("reduce"),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("opens on the first fact used in the draft and says where it came from and where it was used", async () => {
    render(<MemoryPage />);
    const facts = await screen.findByRole("list", { name: "Facts" });
    expect(screen.getByRole("heading", { level: 1, name: "Shared memory" })).toBeVisible();
    expect(within(facts).getAllByRole("listitem")).toHaveLength(12);
    const detail = screen.getByRole("complementary", { name: "Selected fact" });
    expect(await within(detail).findByText("Fact 1, selected")).toBeVisible();
    expect(await within(detail).findByText(/Agenda for Thu 17 Dec, line 1/)).toBeVisible();
    expect(await within(detail).findByRole("link", { name: /Open the original: GitLab #14/ })).toHaveAttribute(
      "href",
      expect.stringMatching(/^https:\/\//),
    );
  });

  it("shows another fact's path when it is chosen, and a fact nobody used stays for later runs", async () => {
    render(<MemoryPage />);
    const facts = await screen.findByRole("list", { name: "Facts" });
    await userEvent.click(within(facts).getByRole("button", { name: /#21 Room note/ }));

    expect(within(facts).getByRole("button", { name: /#21 Room note/ })).toHaveAttribute("aria-pressed", "true");
    const detail = screen.getByRole("complementary", { name: "Selected fact" });
    expect(within(detail).getByText("Fact 4, selected")).toBeVisible();
    expect(within(detail).getByText("Not used yet. It stays here for later runs.")).toBeVisible();
    expect(within(detail).queryByText("the Evidence Checker: source found")).not.toBeInTheDocument();
  });

  it("shows only one agent's facts, sources and uses when its chip is chosen", async () => {
    render(<MemoryPage />);
    await screen.findByRole("list", { name: "Facts" });
    await userEvent.click(screen.getByRole("button", { name: "Research" }));

    expect(screen.getByRole("button", { name: "Research" })).toHaveAttribute("aria-pressed", "true");
    expect(within(screen.getByRole("list", { name: "Facts" })).getAllByRole("listitem")).toHaveLength(2);
    expect(within(screen.getByRole("list", { name: "Sources" })).getAllByRole("listitem")).toHaveLength(1);
  });

  it("switches to the graph, where choosing a fact shows it beside the drawing", async () => {
    render(<MemoryPage />);
    await screen.findByRole("list", { name: "Facts" });
    await userEvent.click(screen.getByRole("button", { name: "Graph", exact: true } as never));

    expect(screen.getByRole("button", { name: "Graph", exact: true } as never)).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("list", { name: "Sources" })).not.toBeInTheDocument();
    // Without WebGL (as here) the graph is the flat drawing of the same rings.
    const graph = screen.getByRole("group", { name: "Facts in the graph" });
    const facts = within(graph).getAllByRole("button", { name: /^Fact \d+:/ });
    expect(facts.length).toBeGreaterThan(1);
    await userEvent.click(facts[1]);

    expect(facts[1]).toHaveAttribute("aria-pressed", "true");
    const number = facts[1].getAttribute("aria-label")?.match(/^Fact (\d+)/)?.[1];
    expect(
      within(screen.getByRole("complementary", { name: "Selected fact" })).getByText(`Fact ${number}, selected`),
    ).toBeVisible();
  });

  it("replays at once to the end for someone who prefers less motion, and the slider names the moment", async () => {
    render(<MemoryPage />);
    // The replay appears once every fact's time has loaded.
    const replay = await screen.findByRole("button", { name: "Replay how the memory grew" }, { timeout: 4000 });
    await userEvent.click(replay);
    const slider = screen.getByRole("slider", { name: "Moment in the run" });
    expect(slider).toHaveAttribute("aria-valuetext", "09:30:13");
    expect(within(screen.getByRole("list", { name: "Facts" })).getAllByRole("button")).toHaveLength(12);
  });
});
