import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ExampleGoals } from "@/components/goal/ExampleGoals";
import { GoalComposer } from "@/components/goal/GoalComposer";

function goalBox(): HTMLElement {
  return screen.getByRole("textbox", { name: "Your goal" });
}

describe("goal composer", () => {
  it("starts the run on Enter and adds a new line on Shift+Enter", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<GoalComposer onSubmit={onSubmit} />);

    await userEvent.type(goalBox(), "Prepare Thursday's group meeting{Shift>}{Enter}{/Shift}");
    expect(onSubmit).not.toHaveBeenCalled();
    expect(goalBox()).toHaveValue("Prepare Thursday's group meeting\n");

    await userEvent.type(goalBox(), "with the open GitLab issues{Enter}");
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith("Prepare Thursday's group meeting\nwith the open GitLab issues");
  });

  it("does not start a run for an empty or blank goal", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<GoalComposer onSubmit={onSubmit} />);
    const start = screen.getByRole("button", { name: "Start the run" });

    expect(start).toBeDisabled();
    await userEvent.type(goalBox(), "   {Enter}");
    expect(start).toBeDisabled();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("fills the goal box when an example is picked, ready to start", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<GoalComposer onSubmit={onSubmit} />);

    await userEvent.click(
      screen.getByRole("button", { name: "Review all open tasks and deadlines before the winter break" }),
    );
    expect(goalBox()).toHaveValue("Review all open tasks and deadlines before the winter break");
    expect(goalBox()).toHaveFocus();

    await userEvent.keyboard("{Enter}");
    expect(onSubmit).toHaveBeenCalledWith("Review all open tasks and deadlines before the winter break");
  });

  it("says plainly when the run does not start, keeps the goal and retries it", async () => {
    const unreachable = "Kyudo's server is not reachable. Check your connection and try again.";
    const onSubmit = vi.fn().mockRejectedValueOnce(new Error(unreachable)).mockResolvedValueOnce(undefined);
    render(<GoalComposer onSubmit={onSubmit} />);

    await userEvent.type(goalBox(), "Remind tutors about exercise sheet 7{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent(unreachable);
    expect(goalBox()).toHaveValue("Remind tutors about exercise sheet 7");

    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onSubmit).toHaveBeenCalledTimes(2);
    expect(onSubmit).toHaveBeenLastCalledWith("Remind tutors about exercise sheet 7");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("locks the goal box and button while the run is starting", async () => {
    let finish: () => void = () => undefined;
    const onSubmit = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    render(<GoalComposer onSubmit={onSubmit} />);

    await userEvent.type(goalBox(), "Prepare Thursday's group meeting{Enter}");
    expect(goalBox()).toBeDisabled();
    expect(screen.getByRole("button", { name: "Starting…" })).toBeDisabled();

    // Once the run has started, the page moves on: a second Enter must not start a second run.
    finish();
    await userEvent.keyboard("{Enter}");
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(goalBox()).toBeDisabled();
  });
});

describe("example goals", () => {
  it("offers every example as a button and hands back the one picked", async () => {
    const onPick = vi.fn();
    const examples = ["Prepare Thursday's group meeting", "Remind tutors about exercise sheet 7"];
    render(<ExampleGoals examples={examples} onPick={onPick} />);

    const list = screen.getByRole("list", { name: "Example goals" });
    expect(
      within(list)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(examples);

    await userEvent.click(screen.getByRole("button", { name: "Remind tutors about exercise sheet 7" }));
    expect(onPick).toHaveBeenCalledWith("Remind tutors about exercise sheet 7");
  });
});
