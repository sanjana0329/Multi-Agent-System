// Owner: M01 Shiv
/**
 * How the 3D Kyudo robot behaves, without three.js so it can be tested: where it looks (at the
 * pointer or the field you type in), how it looks around while it thinks, and when it blinks.
 * A gaze is two numbers from -1 to 1: left/right and up/down (down is positive, like the screen).
 */

export interface Gaze {
  x: number;
  y: number;
}

export interface ScreenPoint {
  x: number;
  y: number;
}

/** Seconds from one blink to the next; every third time it blinks twice. */
const BLINK_EVERY = 4.6;
const BLINK_LENGTH = 0.16;
const SECOND_BLINK_AT = 0.28;

const clamp = (value: number): number => Math.min(1, Math.max(-1, value));

/** Where to look for a point on screen, seen from the robot; `reach` is the distance of a full turn. */
export function gazeToward(target: ScreenPoint, robot: ScreenPoint, reach: number): Gaze {
  return { x: clamp((target.x - robot.x) / reach), y: clamp((target.y - robot.y) / reach) };
}

/** While a run starts: looks from side to side, a little upwards, as if thinking it over. */
export function thinkingGaze(seconds: number): Gaze {
  return { x: Math.sin(seconds * 2.4) * 0.85, y: -0.25 + Math.sin(seconds * 1.7) * 0.1 };
}

/** How open the eyes are at a moment: 1 open, down to 0.1 in the middle of a blink. */
export function blinkAmount(seconds: number): number {
  const round = Math.floor(seconds / BLINK_EVERY);
  const into = seconds - round * BLINK_EVERY;
  const closing = (start: number): number | null =>
    into >= start && into < start + BLINK_LENGTH ? 1 - 0.9 * Math.sin((Math.PI * (into - start)) / BLINK_LENGTH) : null;
  return closing(0) ?? (round % 3 === 2 ? closing(SECOND_BLINK_AT) : null) ?? 1;
}
