import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AgentIcon } from "@/components/brand/AgentIcon";
import type { RunAgentName } from "@/lib/contracts";

const AGENTS: RunAgentName[] = [
  "coordinator",
  "research",
  "project",
  "teaching",
  "student",
  "meeting",
  "communication",
  "paper_journey",
  "evidence",
];

function drawing(agent: string): string {
  const { container, unmount } = render(<AgentIcon agent={agent} />);
  const svg = container.querySelector("svg");
  const markup = svg?.innerHTML ?? "";
  expect(svg).toHaveAttribute("aria-hidden", "true");
  unmount();
  return markup;
}

describe("AgentIcon", () => {
  it("gives every agent its own drawing, as decoration next to the agent's name", () => {
    const drawings = AGENTS.map(drawing);

    expect(new Set(drawings).size).toBe(AGENTS.length);
  });

  it("still draws something neutral for an agent it does not know yet", () => {
    expect(drawing("reviewer")).not.toBe("");
    expect(drawing("reviewer")).not.toBe(drawing("research"));
  });
});
