import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GoalRobot } from "@/components/goal/GoalRobot";

describe("GoalRobot", () => {
  it("shows the flat robot where the browser cannot draw 3D, as decoration screen readers skip", () => {
    const { container } = render(<GoalRobot thinking={false} />);

    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelector("[data-mood]")).toHaveAttribute("data-mood", "idle");
  });

  it("thinks while a run starts", () => {
    const { container } = render(<GoalRobot thinking />);

    expect(container.querySelector("[data-mood]")).toHaveAttribute("data-mood", "thinking");
  });
});
