import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RunsView } from "@/components/runs/RunsView";
import { resetMockState } from "@/lib/api";
import { demoRuns } from "@/mocks/runs";

describe("the runs page", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MOCKS", "1");
    resetMockState();
  });

  it("lists every run with who worked on it, what it found and its state", async () => {
    render(<RunsView />);
    const rows = within(await screen.findByRole("list", { name: "Runs" })).getAllByRole("listitem");
    expect(rows).toHaveLength(3);

    const meeting = rows[0];
    expect(within(meeting).getByRole("link", { name: demoRuns[0].goal })).toHaveAttribute(
      "href",
      `/inbox/${demoRuns[0].id}`,
    );
    expect(await within(meeting).findByText("12 facts, 6 drafts")).toBeVisible();
    expect(within(meeting).getByText("5 agents, 1 writer")).toBeVisible();
    expect(within(meeting).getByText("Waiting for you")).toBeVisible();

    const papers = rows[1];
    expect(within(papers).getByRole("link", { name: demoRuns[1].goal })).toHaveAttribute(
      "href",
      `/run/${demoRuns[1].id}`,
    );
    expect(await within(papers).findByText("2 facts, 1 draft")).toBeVisible();
    expect(within(papers).getByText("Research, 1 writer")).toBeVisible();
    expect(within(rows[2]).getByText("Stopped")).toBeVisible();
  });

  it("shows only the runs waiting for you when that tab is chosen", async () => {
    const user = userEvent.setup();
    render(<RunsView />);
    await screen.findByRole("list", { name: "Runs" });
    await user.click(screen.getByRole("button", { name: "Waiting for you (1)" }));

    expect(screen.getByRole("button", { name: "Waiting for you (1)" })).toHaveAttribute("aria-pressed", "true");
    const rows = within(screen.getByRole("list", { name: "Runs" })).getAllByRole("listitem");
    expect(rows).toHaveLength(1);
    expect(within(rows[0]).getByRole("link", { name: demoRuns[0].goal })).toBeVisible();
  });

  it("adds up in the margin what all runs found", async () => {
    render(<RunsView />);
    const margin = screen.getByRole("complementary", { name: "So far" });
    expect(await within(margin).findByText("14 facts found")).toBeVisible();
    expect(within(margin).getByText("1 line taken out")).toBeVisible();
    expect(within(margin).getByText("1 draft decided by you")).toBeVisible();
  });
});
