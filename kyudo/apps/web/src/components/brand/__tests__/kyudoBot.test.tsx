import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { KyudoBot } from "@/components/brand/KyudoBot";

describe("KyudoBot", () => {
  it("is a named picture when it says something, e.g. what Kyudo is doing", () => {
    render(<KyudoBot label="Kyudo is planning your goal" mood="thinking" />);

    const bot = screen.getByRole("img", { name: "Kyudo is planning your goal" });
    expect(bot).toHaveAttribute("data-mood", "thinking");
  });

  it("is hidden from screen readers when it is only decoration next to the wordmark", () => {
    const { container } = render(<KyudoBot />);

    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelector("svg")).toHaveAttribute("data-mood", "idle");
  });

  it("keeps the logo's proportions at any height", () => {
    const { container } = render(<KyudoBot size={40} />);

    const svg = container.querySelector("svg");
    expect(svg).toHaveAttribute("height", "40");
    expect(svg).toHaveAttribute("width", "33");
  });
});
