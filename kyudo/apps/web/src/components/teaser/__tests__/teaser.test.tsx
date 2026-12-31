import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LockedAgentCard } from "@/components/teaser/LockedAgentCard";

/** Agent 8 as the audience sees it on the arrows page at one fixed moment: no name yet. */
function renderAgentEight(today?: string) {
  render(<LockedAgentCard number="08" unlocksOn="2027-02-04" today={today ? new Date(today) : undefined} />);
}

describe("LockedAgentCard", () => {
  it("names the agent by its number and the day it opens, as on the board", () => {
    renderAgentEight("2026-12-14T09:00:00+01:00");

    const card = screen.getByRole("article", { name: "Agent 8" });
    expect(within(card).getByRole("heading", { name: "Agent 8" })).toBeInTheDocument();
    expect(within(card).getByText("Opens Thu 4 Feb 2027")).toBeInTheDocument();
  });

  it("says it is locked in words, not only with the drawn lock", () => {
    renderAgentEight("2026-12-14T09:00:00+01:00");

    expect(screen.getByRole("img", { name: "Locked" })).toBeInTheDocument();
  });

  it("names the day even before it knows today", () => {
    renderAgentEight();

    expect(screen.getByText("Opens Thu 4 Feb 2027")).toBeInTheDocument();
  });

  it.each([
    ["just after midnight in Berlin, still the day before in UTC", "2027-02-03T23:30:00Z", "Opens today"],
    ["on 4 February", "2027-02-04T08:00:00+01:00", "Opens today"],
  ])("says 'Opens today' %s", (_case, today, expected) => {
    renderAgentEight(today);

    expect(screen.getByText(expected)).toBeInTheDocument();
  });

  it("no longer claims to be locked once the day has passed", () => {
    renderAgentEight("2027-02-05T09:00:00+01:00");

    expect(screen.getByText("Open since Thu 4 Feb 2027")).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "Locked" })).not.toBeInTheDocument();
  });

  it("shows the name and promise once they may be told", () => {
    render(
      <LockedAgentCard
        number="08"
        name="Paper Journey"
        promise="Guides a paper from topic to submission."
        unlocksOn="2027-02-04"
      />,
    );

    const card = screen.getByRole("article", { name: "Agent 8 Paper Journey" });
    expect(card).toHaveTextContent("Guides a paper from topic to submission.");
  });
});
