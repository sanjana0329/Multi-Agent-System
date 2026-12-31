import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { GoalRobot } from "@/components/goal/GoalRobot";

// A phone that can draw 3D: narrow screen, WebGL on, no wish for less motion.
vi.mock("@/lib/hooks/useDraw3D", () => ({ useDraw3D: () => true }));
vi.mock("@/lib/hooks/useWideScreen", () => ({ useWideScreen: () => false }));
vi.mock("next/dynamic", () => ({
  default: () =>
    function Robot3D({ mood }: { mood: string }) {
      return <div data-robot-3d={mood} />;
    },
}));

describe("GoalRobot on a phone", () => {
  it("draws the compact robot in 3D above the goal box", () => {
    const { container } = render(<GoalRobot thinking={false} compact />);

    expect(container.querySelector("[data-robot-3d]")).toHaveAttribute("data-robot-3d", "idle");
  });

  it("leaves the large robot flat, so a phone never draws two 3D robots", () => {
    const { container } = render(<GoalRobot thinking={false} />);

    expect(container.querySelector("[data-robot-3d]")).not.toBeInTheDocument();
  });
});
