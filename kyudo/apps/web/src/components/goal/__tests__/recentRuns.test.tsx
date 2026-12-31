import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RecentRuns } from "@/components/goal/RecentRuns";
import { resetMockState } from "@/lib/api";
import { demoRuns } from "@/mocks/runs";

describe("recent runs in the goal page's margin", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MOCKS", "1");
    resetMockState();
  });

  it("says it is loading, then lists the newest runs with their state or what they found", async () => {
    render(<RecentRuns />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading runs");

    const notes = within(await screen.findByRole("list")).getAllByRole("listitem");
    expect(notes).toHaveLength(3);
    expect(within(notes[0]).getByRole("link", { name: demoRuns[0].goal })).toHaveAttribute(
      "href",
      `/inbox/${demoRuns[0].id}`,
    );
    expect(within(notes[0]).getByText("Waiting for you")).toBeVisible();
    expect(await within(notes[1]).findByText("2 facts, 1 draft")).toBeVisible();
    expect(within(notes[2]).getByText("Stopped")).toBeVisible();
    expect(screen.getByRole("link", { name: "All runs" })).toHaveAttribute("href", "/runs");
  });
});
