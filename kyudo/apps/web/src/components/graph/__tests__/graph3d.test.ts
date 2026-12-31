import { describe, expect, it } from "vitest";
import { type Vec3, flight, layoutGraph3D } from "@/components/graph/graph3d";
import type { GraphElements } from "@/lib/contracts";
import { demoGraphElements } from "@/mocks/graphElements";

function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/** The same graph a moment earlier: the last `missing` facts (and their lines) not found yet. */
function earlier(elements: GraphElements, missing: number): GraphElements {
  const facts = elements.nodes.filter((node) => node.kind === "fact");
  const gone = new Set(facts.slice(facts.length - missing).map((fact) => fact.id));
  return {
    nodes: elements.nodes.filter((node) => !gone.has(node.id)),
    edges: elements.edges.filter((edge) => !gone.has(edge.source)),
  };
}

describe("layoutGraph3D", () => {
  it("places each fact close to the source it came from, and lets it fly out of that source", () => {
    const layout = layoutGraph3D(demoGraphElements);
    const byId = new Map(layout.nodes.map((node) => [node.id, node]));

    const issue = byId.get("gitlab-issue-14");
    const gitlab = byId.get("src-gitlab");
    expect(issue && gitlab).toBeTruthy();
    if (!issue || !gitlab) return;
    expect(distance(issue.position, gitlab.position)).toBeLessThan(2.6);
    expect(issue.origin).toEqual(gitlab.position);
    expect(layout.edges).toContainEqual({ id: "e-gitlab-issue-14", from: "gitlab-issue-14", to: "src-gitlab" });
  });

  it("keeps every node where it was while the graph grows during a run", () => {
    const before = layoutGraph3D(earlier(demoGraphElements, 4));
    const after = new Map(layoutGraph3D(demoGraphElements).nodes.map((node) => [node.id, node.position]));

    for (const node of before.nodes) expect(after.get(node.id)).toEqual(node.position);
  });

  it("spreads the sources apart so their clusters of facts do not run into each other", () => {
    const sources = layoutGraph3D(demoGraphElements).nodes.filter((node) => node.kind === "source");

    for (const [index, a] of sources.entries()) {
      for (const b of sources.slice(index + 1)) expect(distance(a.position, b.position)).toBeGreaterThan(3.5);
    }
  });

  it("leaves out lines to nodes that are not there yet, and keeps a fact without a source in the middle", () => {
    const layout = layoutGraph3D({
      nodes: [{ id: "orphan", label: "Room 1/336 booked", kind: "fact", agent: "meeting" }],
      edges: [{ id: "e-orphan", source: "orphan", target: "src-not-yet", label: "wasDerivedFrom" }],
    });

    expect(layout.edges).toEqual([]);
    expect(distance(layout.nodes[0].position, { x: 0, y: 0, z: 0 })).toBeLessThan(2);
  });

  it("says how far the drawing reaches, so the camera can frame all of it", () => {
    const layout = layoutGraph3D(demoGraphElements);

    const farthest = Math.max(...layout.nodes.map((node) => distance(node.position, { x: 0, y: 0, z: 0 })));
    expect(layout.radius).toBeCloseTo(farthest, 5);
  });
});

describe("flight", () => {
  it("starts at 0, lands at 1 and slows down as it arrives", () => {
    expect(flight(0)).toBe(0);
    expect(flight(-1)).toBe(0);
    expect(flight(0.45)).toBeGreaterThan(0.75);
    expect(flight(10)).toBe(1);
  });
});
