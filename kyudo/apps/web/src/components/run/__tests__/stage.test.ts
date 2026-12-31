import { describe, expect, it } from "vitest";
import { STAGE, gazeAt, memorySlot, stageLayout, stagePieces } from "@/components/run/stage";
import type { RunEvent } from "@/lib/contracts";
import { demoRunEvents } from "@/mocks/runEvents";

/** The demo run up to and including the moment this agent is done. */
function untilDone(agent: RunEvent["agent"]): RunEvent[] {
  return demoRunEvents.slice(0, demoRunEvents.findIndex((e) => e.agent === agent && e.status === "done") + 1);
}

describe("the live stage", () => {
  const agents = ["project", "research", "teaching", "student", "meeting", "communication", "evidence"];

  it("stands the agents on an arc in front of the robot, left to right, mirrored round the middle", () => {
    const places = stageLayout(agents);
    const xs = agents.map((agent) => places.get(agent)?.x ?? Number.NaN);
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
    expect(xs[0]).toBeCloseTo(-xs[6]);
    expect(places.get("student")?.x).toBeCloseTo(0);
    expect(Math.max(...xs.map(Math.abs))).toBeLessThanOrEqual(STAGE.reach);
  });

  it("staggers many agents in two rows, so their names have room", () => {
    const places = stageLayout(agents);
    expect(places.get("research")?.z).toBeLessThan(places.get("project")?.z ?? 0);
    expect(places.get("research")?.y).toBeGreaterThan(places.get("project")?.y ?? 0);
    const few = stageLayout(["project", "research", "teaching"]);
    expect(few.get("research")?.y).toBe(few.get("project")?.y);
  });

  it("puts a single agent in the middle", () => {
    expect(stageLayout(["research"]).get("research")).toMatchObject({ x: 0 });
  });

  it("spreads facts round the shared memory ring", () => {
    const first = memorySlot(0);
    const second = memorySlot(1);
    expect(Math.hypot(first.x, first.z)).toBeCloseTo(STAGE.memoryRadius);
    expect(Math.atan2(second.z, second.x) - Math.atan2(first.z, first.x)).not.toBeCloseTo(0);
  });

  it("looks left at an agent on the left and down at the agents below", () => {
    const gaze = gazeAt({ x: -2.5, y: STAGE.agentHeight, z: 1 });
    expect(gaze.x).toBeLessThan(0);
    expect(gaze.y).toBeGreaterThan(0);
    expect(Math.abs(gazeAt({ x: -40, y: 0, z: 0 }).x)).toBeLessThanOrEqual(1);
  });

  it("turns what the agents reported into facts, drafts and lines taken out", () => {
    const all = stagePieces(demoRunEvents);
    expect(all.facts.map((fact) => fact.agent)).toEqual([
      "teaching",
      "student",
      "student",
      "project",
      "project",
      "project",
      "project",
      "research",
      "research",
      "meeting",
      "meeting",
      "meeting",
    ]);
    expect(new Set(all.facts.map((fact) => fact.key)).size).toBe(12);
    expect(all.drafts).toBe(3);
    expect(all.removed).toBe(1);

    const early = stagePieces(untilDone("teaching"));
    expect(early).toEqual({ facts: [{ key: "teaching-0", agent: "teaching" }], drafts: 0, removed: 0 });
  });
});
