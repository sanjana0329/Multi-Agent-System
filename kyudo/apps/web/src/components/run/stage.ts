// Owner: M01 Shiv
/**
 * The geometry and the story of the run's live stage, as plain functions: the Coordinator (the
 * Kyudo robot) stands in the middle, its agents on an arc in front of it (in two staggered rows
 * when there are many, so every name has room), and the shared memory
 * is a ring round the robot's feet where every fact an agent found settles. The drafts float
 * by the robot; a line the Evidence Checker takes out falls away from them. Scene units.
 */
import { countsFindings } from "@/components/run/trace";
import type { RunEvent } from "@/lib/contracts";

export interface StagePoint {
  x: number;
  y: number;
  z: number;
}

export const STAGE = {
  /** The furthest an agent stands from the middle, left or right. */
  reach: 2.75,
  /** How much further back and higher the second row stands. */
  rowBack: 1.6,
  rowUp: 0.85,
  /** Half the arc's angle with seven agents, in radians. */
  arc: 1.12,
  /** How much nearer the middle of the arc is than its ends. */
  depth: 1.7,
  agentHeight: -1.8,
  robotHeight: 1.25,
  robotScale: 0.34,
  /** The robot's eyes, where it looks from. */
  eyes: { x: 0, y: 2.05, z: 0.4 },
  memoryRadius: 1.55,
  memoryHeight: 0.12,
} as const;

/** At most this many facts per agent fly in; the words beside the stage carry the full count. */
const MOST_FACTS = 6;
const MOST_DRAFTS = 4;
const MOST_REMOVED = 4;
/** Turning by the golden angle spreads any number of facts evenly, and earlier ones never move. */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/**
 * Where each agent stands: on an arc in front of the robot, in the given order from left to
 * right. From five agents on, every second one stands a row further back and higher.
 */
export function stageLayout(agents: string[]): Map<string, StagePoint> {
  const half = STAGE.arc * Math.min(1, Math.max(0, agents.length - 1) / 6);
  const radius = STAGE.reach / Math.sin(STAGE.arc);
  return new Map(
    agents.map((agent, index) => {
      const angle = agents.length === 1 ? 0 : -half + (2 * half * index) / (agents.length - 1);
      const back = agents.length > 4 && index % 2 === 1;
      return [
        agent,
        {
          x: radius * Math.sin(angle),
          y: STAGE.agentHeight + (back ? STAGE.rowUp : 0),
          z: 0.4 + STAGE.depth * Math.cos(angle) - (back ? STAGE.rowBack : 0),
        },
      ];
    }),
  );
}

/** Where the fact with this number settles on the shared memory ring. */
export function memorySlot(index: number): StagePoint {
  const angle = index * GOLDEN_ANGLE;
  return {
    x: STAGE.memoryRadius * Math.cos(angle),
    y: STAGE.memoryHeight + ((index % 3) - 1) * 0.07,
    z: STAGE.memoryRadius * Math.sin(angle),
  };
}

/** Where the robot should look to see a point: -1 (left, up) to 1 (right, down) each way. */
export function gazeAt(point: StagePoint): { x: number; y: number } {
  const clamp = (value: number): number => Math.max(-1, Math.min(1, value));
  return {
    x: clamp((point.x - STAGE.eyes.x) / 3.2),
    y: clamp((STAGE.eyes.y - point.y) / 4),
  };
}

export interface StageFact {
  /** Stable across renders: the agent and the fact's number. */
  key: string;
  agent: string;
}

export interface StagePieces {
  /** Facts in the order the agents reported them. */
  facts: StageFact[];
  /** E-mails Communication drafted. */
  drafts: number;
  /** Lines without a source the Evidence Checker took out. */
  removed: number;
}

/** What the agents have reported so far, as pieces on the stage. */
export function stagePieces(events: RunEvent[]): StagePieces {
  const facts: StageFact[] = [];
  const counted = new Set<string>();
  let drafts = 0;
  let removed = 0;
  for (const event of events) {
    if (event.status !== "done" || counted.has(event.agent)) continue;
    counted.add(event.agent);
    if (event.agent === "communication") drafts = Math.min(event.finding_count, MOST_DRAFTS);
    else if (event.agent === "evidence") removed = Math.min(event.finding_count, MOST_REMOVED);
    else if (countsFindings(event.agent)) {
      const count = Math.min(event.finding_count, MOST_FACTS);
      for (let index = 0; index < count; index += 1) facts.push({ key: `${event.agent}-${index}`, agent: event.agent });
    }
  }
  return { facts, drafts, removed };
}
