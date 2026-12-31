import { describe, expect, it } from "vitest";
import { RINGS, graphLayout, shortLabel } from "@/components/memory/graphLayout";
import { memoryModel } from "@/components/memory/memoryModel";
import { demoDraft } from "@/mocks/draft";
import { demoGraphElements } from "@/mocks/graphElements";

const model = memoryModel(demoGraphElements, demoDraft, "Agenda for Thu 17 Dec");
const ring = (pos: [number, number, number]) => Math.hypot(pos[0], pos[2]);
const angle = (pos: [number, number, number]) => Math.atan2(pos[2], pos[0]);

describe("the shared memory as a 3D graph", () => {
  it("puts the drafts round the robot, the facts on the next ring and the sources outside", () => {
    const layout = graphLayout(model, null);
    expect(layout.uses.map((use) => use.id)).toEqual(model.uses.map((use) => use.id));
    for (const use of layout.uses) expect(ring(use.pos)).toBeCloseTo(RINGS.uses);
    for (const fact of layout.facts) expect(ring(fact.pos)).toBeCloseTo(RINGS.facts);
    for (const source of layout.sources) expect(ring(source.pos)).toBeCloseTo(RINGS.sources);
    expect(layout.facts.map((fact) => fact.number).sort((a, b) => a - b)).toEqual(model.facts.map((f) => f.number));
  });

  it("keeps each source beside its own facts", () => {
    const layout = graphLayout(model, null);
    const arxiv = layout.sources.find((source) => source.id === "src-arxiv");
    if (!arxiv) throw new Error("No arXiv source in the demo memory");
    for (const paper of layout.facts.filter((fact) => fact.sourceId === "src-arxiv")) {
      const turn = angle(paper.pos) - angle(arxiv.pos);
      expect(Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)))).toBeLessThan(Math.PI / 4);
    }
  });

  it("joins every fact to its source and to what used it, the unused ones with a dashed line", () => {
    const layout = graphLayout(model, null);
    const unused = model.facts.filter((fact) => fact.usedIn.length === 0).length;
    expect(layout.edges.filter((edge) => edge.dashed)).toHaveLength(unused);
    expect(layout.edges.filter((edge) => edge.kind === "found")).toHaveLength(model.facts.length);
    expect(layout.edges.filter((edge) => edge.kind === "draft")).toHaveLength(layout.uses.length);
  });

  it("lights the chosen fact's path and runs it from the source to the run in the middle", () => {
    const fact = model.facts[0];
    const layout = graphLayout(model, fact.id);
    expect(layout.facts.find((f) => f.id === fact.id)?.lit).toBe(true);
    expect(layout.sources.find((s) => s.id === fact.sourceId)?.lit).toBe(true);
    expect(layout.path).toHaveLength(4);
    expect(layout.path[0]).toEqual(layout.sources.find((s) => s.id === fact.sourceId)?.pos);
    expect(layout.path.at(-1)).toEqual([0, 0.2, 0]);
    expect(graphLayout(model, null).path).toEqual([]);
  });

  it("keeps labels short enough to sit in the drawing", () => {
    expect(shortLabel("Thursday's meeting: SSE reconnect (#14) due Fri 18 Dec", 24)).toBe("Thursday's meeting: SSE…");
    expect(shortLabel("Agenda for Thu 17 Dec", 24)).toBe("Agenda for Thu 17 Dec");
  });
});
