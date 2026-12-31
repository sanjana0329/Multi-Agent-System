import { describe, expect, it } from "vitest";
import { blinkAmount, gazeToward, thinkingGaze } from "@/components/brand/bot3d";

describe("gazeToward", () => {
  const robot = { x: 900, y: 400 };

  it("looks left and down at a text box to the lower left of it", () => {
    const gaze = gazeToward({ x: 500, y: 560 }, robot, 800);

    expect(gaze.x).toBeCloseTo(-0.5);
    expect(gaze.y).toBeCloseTo(0.2);
  });

  it("looks straight ahead when the pointer is on it, and never further than the edge of its eyes", () => {
    expect(gazeToward(robot, robot, 800)).toEqual({ x: 0, y: 0 });
    expect(gazeToward({ x: -4000, y: 9000 }, robot, 800)).toEqual({ x: -1, y: 1 });
  });
});

describe("thinkingGaze", () => {
  it("looks from side to side while it thinks, a little upwards", () => {
    const glances = [0, 0.4, 0.8, 1.2, 1.6, 2.0, 2.4].map(thinkingGaze);

    expect(Math.min(...glances.map((gaze) => gaze.x))).toBeLessThan(-0.5);
    expect(Math.max(...glances.map((gaze) => gaze.x))).toBeGreaterThan(0.5);
    for (const gaze of glances) expect(gaze.y).toBeLessThan(0);
  });
});

describe("blinkAmount", () => {
  it("keeps the eyes open most of the time and closes them briefly now and then", () => {
    expect(blinkAmount(2)).toBe(1);
    expect(blinkAmount(0.08)).toBeLessThan(0.3);
    expect(blinkAmount(4.6 + 0.08)).toBeLessThan(0.3);
  });

  it("blinks twice in a row every third time, like a living face", () => {
    expect(blinkAmount(0.36)).toBe(1);
    expect(blinkAmount(2 * 4.6 + 0.36)).toBeLessThan(0.3);
  });
});
