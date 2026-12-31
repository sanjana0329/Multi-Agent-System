// Owner: M01 Shiv
/**
 * The maths behind the 3D shared memory, without three.js so it loads and tests cheaply:
 * where each source and fact sits and how a new fact flies in (whether to draw in 3D at all:
 * lib/hooks/useDraw3D). Places never depend on what arrives later, so nothing jumps while the
 * graph grows during a run.
 */
import type { GraphElements } from "@/lib/contracts";

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface PlacedNode {
  id: string;
  label: string;
  kind: "fact" | "source";
  /** Agent that found the fact; null for sources. */
  agent: string | null;
  /** Where it rests. */
  position: Vec3;
  /** Where it flies in from: its source for a fact, the middle for a source. */
  origin: Vec3;
  /** Sources this fact came from; empty for sources and for facts without a known source. */
  sources: string[];
}

/** A line from a fact to the source it was derived from. */
export interface PlacedEdge {
  id: string;
  from: string;
  to: string;
}

export interface Layout3D {
  nodes: PlacedNode[];
  edges: PlacedEdge[];
  /** Distance of the farthest node from the middle: what the camera has to frame. */
  radius: number;
}

const CENTER: Vec3 = { x: 0, y: 0, z: 0 };
/** Sources follow each other by the golden angle, so any number of them spreads evenly. */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const SOURCES_PER_RING = 5;
const SOURCE_RING = 5.4;
const RING_STEP = 3;
/** Gentle height steps, so the sources do not sit on one flat plate. */
const SOURCE_HEIGHTS = [0, 1.1, -1.1];
/** Facts sit on small shells around their source, a little turned away from the middle. */
const FACT_SHELL = 2.2;
const SHELL_STEP = 0.55;
const FACTS_PER_SHELL = 14;
const OUTWARD = 0.6;
const ORPHAN_SHELL = 1.2;
/** Seconds a new node takes to fly to its place. */
const FLIGHT_SECONDS = 0.9;

function plus(a: Vec3, b: Vec3, scale = 1): Vec3 {
  return { x: a.x + b.x * scale, y: a.y + b.y * scale, z: a.z + b.z * scale };
}

function unit(v: Vec3): Vec3 {
  const length = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / length, y: v.y / length, z: v.z / length };
}

/** The k-th of n evenly spread directions on a sphere (Fibonacci sphere). */
function sphereDirection(k: number, n: number): Vec3 {
  const y = 1 - (2 * (k + 0.5)) / n;
  const r = Math.sqrt(1 - y * y);
  const angle = k * GOLDEN_ANGLE;
  return { x: Math.cos(angle) * r, y, z: Math.sin(angle) * r };
}

function sourcePlace(index: number): Vec3 {
  const radius = SOURCE_RING + Math.floor(index / SOURCES_PER_RING) * RING_STEP;
  const angle = index * GOLDEN_ANGLE;
  return {
    x: Math.cos(angle) * radius,
    y: SOURCE_HEIGHTS[index % SOURCE_HEIGHTS.length],
    z: Math.sin(angle) * radius,
  };
}

/** The n-th fact around a home point: shell by shell, the first shell closest. */
function factPlace(home: Vec3, nth: number, shell: number, outward: Vec3): Vec3 {
  const direction = unit(plus(sphereDirection(nth % FACTS_PER_SHELL, FACTS_PER_SHELL), outward, OUTWARD));
  const distance = shell + Math.floor(nth / FACTS_PER_SHELL) * SHELL_STEP;
  return plus(home, direction, distance);
}

/** Every source and fact placed in 3D, with the lines between them that both ends exist for. */
export function layoutGraph3D(elements: GraphElements): Layout3D {
  const sources = elements.nodes.filter((node) => node.kind === "source");
  const sourceAt = new Map(sources.map((source, index) => [source.id, sourcePlace(index)]));
  const known = new Set(elements.nodes.map((node) => node.id));
  const edges: PlacedEdge[] = elements.edges
    .filter((edge) => known.has(edge.source) && known.has(edge.target))
    .map((edge) => ({ id: edge.id, from: edge.source, to: edge.target }));

  const factsSoFar = new Map<string, number>();
  const nodes: PlacedNode[] = elements.nodes.map((node) => {
    const base = { id: node.id, label: node.label, kind: node.kind, agent: node.agent ?? null };
    const own = sourceAt.get(node.id);
    if (own) return { ...base, position: own, origin: CENTER, sources: [] };

    const from = edges.filter((edge) => edge.from === node.id && sourceAt.has(edge.to)).map((edge) => edge.to);
    const homeId = from[0] ?? "";
    const home = sourceAt.get(homeId) ?? CENTER;
    const nth = factsSoFar.get(homeId) ?? 0;
    factsSoFar.set(homeId, nth + 1);
    const position = from.length
      ? factPlace(home, nth, FACT_SHELL, unit({ x: home.x, y: 0, z: home.z }))
      : factPlace(CENTER, nth, ORPHAN_SHELL, CENTER);
    return { ...base, position, origin: home, sources: from };
  });

  const radius = Math.max(0, ...nodes.map((node) => Math.hypot(node.position.x, node.position.y, node.position.z)));
  return { nodes, edges, radius };
}

/** How far along its flight a node is after `seconds`: 0 to 1, slowing down as it lands. */
export function flight(seconds: number): number {
  const progress = Math.min(1, Math.max(0, seconds / FLIGHT_SECONDS));
  return 1 - (1 - progress) ** 3;
}
