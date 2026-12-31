import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { WhyPanel } from "@/components/why/WhyPanel";
import { demoProvenance } from "@/mocks/provenance";

const issue14 = demoProvenance["gitlab-issue-14"];
const roomBooking = demoProvenance["room-booking"];
const suspiciousIssue = demoProvenance["gitlab-issue-21"];
const paper = demoProvenance["arxiv-2610.37237"];

/** A screen with a "Why?" button, the way the inbox uses the panel. */
function ScreenWithWhyButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Show sources
      </button>
      <WhyPanel open={open} title="Fix SSE reconnect" provenance={[issue14]} onClose={() => setOpen(false)} />
    </>
  );
}

describe("WhyPanel", () => {
  it("renders every fact with its source link, agent, reading time, confidence and status", () => {
    render(<WhyPanel open title="Fix SSE reconnect" provenance={[issue14, paper]} onClose={vi.fn()} />);

    const [first, second, ...rest] = screen.getAllByRole("listitem");
    expect(rest).toHaveLength(0);

    expect(within(first).getByRole("link", { name: "Open original: GitLab #14 (opens in a new tab)" })).toHaveAttribute(
      "href",
      "https://gitlab.example.org/vsr-demo/kyudo-demo/-/issues/14",
    );
    expect(first).toHaveTextContent("Found by the Project agent");
    expect(first).toHaveTextContent("Mon 14 Dec, 09:30");
    expect(within(first).getByRole("meter", { name: "Confidence 100 percent" })).toBeInTheDocument();
    expect(within(first).getByText("Verified")).toBeInTheDocument();

    expect(
      within(second).getByRole("link", { name: "Open original: arXiv 2610.37237 (opens in a new tab)" }),
    ).toHaveAttribute("href", "https://arxiv.org/abs/2610.37237");
    expect(second).toHaveTextContent("Found by the Research agent");
    expect(within(second).getByRole("meter", { name: "Confidence 71 percent" })).toBeInTheDocument();
    expect(within(second).getByText("Not checked")).toBeInTheDocument();
  });

  it("warns about a suspicious fact but still links to its source", () => {
    render(<WhyPanel open title="Update the demo data" provenance={[suspiciousIssue]} onClose={vi.fn()} />);

    expect(screen.getByText("Suspicious")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open original: GitLab #21 (opens in a new tab)" })).toHaveAttribute(
      "href",
      "https://gitlab.example.org/vsr-demo/kyudo-demo/-/issues/21",
    );
  });

  it("is a dialog named after the statement, and Esc calls onClose", async () => {
    const onClose = vi.fn();
    render(<WhyPanel open title="Fix SSE reconnect" provenance={[issue14]} onClose={onClose} />);

    expect(screen.getByRole("dialog", { name: "Why? Fix SSE reconnect" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");

    expect(onClose).toHaveBeenCalledOnce();
  });

  it.each([
    ["the checker found no source", roomBooking],
    ["the link is missing, whatever the status says", { ...issue14, source_url: "" }],
  ])("shows 'No source found' without any link when %s", (_case, fact) => {
    render(<WhyPanel open title="Room 1/B201 is booked for Thursday" provenance={[fact]} onClose={vi.fn()} />);

    expect(screen.getByText("No source found")).toBeInTheDocument();
    expect(screen.getByText("No source")).toBeInTheDocument();
    expect(screen.queryByText("Verified")).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("shows 'No source found' when there are no facts at all", () => {
    render(<WhyPanel open title="Room 1/B201 is booked for Thursday" provenance={[]} onClose={vi.fn()} />);

    expect(screen.getByText("No source found")).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("moves focus into the panel on open and back to the trigger on close", async () => {
    render(<ScreenWithWhyButton />);
    const trigger = screen.getByRole("button", { name: "Show sources" });

    await userEvent.click(trigger);
    expect(screen.getByRole("dialog")).toContainElement(document.activeElement as HTMLElement);

    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("keeps Tab inside the panel in both directions", async () => {
    render(<ScreenWithWhyButton />);
    await userEvent.click(screen.getByRole("button", { name: "Show sources" }));
    const close = screen.getByRole("button", { name: "Close" });
    const lastLink = screen.getByRole("link", { name: "Open original: GitLab #14 (opens in a new tab)" });

    await userEvent.tab({ shift: true });
    expect(lastLink).toHaveFocus();

    await userEvent.tab();
    expect(close).toHaveFocus();
  });

  it("closes when the dimmed page behind it is clicked", async () => {
    const onClose = vi.fn();
    render(<WhyPanel open title="Fix SSE reconnect" provenance={[issue14]} onClose={onClose} />);

    await userEvent.click(screen.getByTestId("why-backdrop"));

    expect(onClose).toHaveBeenCalledOnce();
  });
});
