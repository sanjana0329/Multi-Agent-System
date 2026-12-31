import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";

describe("EmptyState", () => {
  it("says what is missing and offers the next step", () => {
    render(
      <EmptyState title="No runs yet." action={{ href: "/goal", label: "Set a goal" }}>
        Runs appear here once you start one.
      </EmptyState>,
    );
    expect(screen.getByText("No runs yet.")).toBeInTheDocument();
    expect(screen.getByText("Runs appear here once you start one.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Set a goal" })).toHaveAttribute("href", "/goal");
  });
});

describe("LoadingState", () => {
  it("is announced to screen readers with its label", () => {
    render(<LoadingState label="Loading runs" rows={2} />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading runs");
  });
});

describe("ErrorState", () => {
  it("shows the message as an alert and retries on request", async () => {
    const onRetry = vi.fn();
    render(<ErrorState message="The API did not answer." onRetry={onRetry} />);
    expect(screen.getByRole("alert")).toHaveTextContent("The API did not answer.");
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("has no retry button when nothing can be retried", () => {
    render(<ErrorState message="This run no longer exists." />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
