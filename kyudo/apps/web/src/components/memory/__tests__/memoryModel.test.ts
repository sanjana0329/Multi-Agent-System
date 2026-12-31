import { describe, expect, it } from "vitest";
import { chainOf, defaultFact, memoryModel, onlyAgent, replayWindow, visibleAt } from "@/components/memory/memoryModel";
import { demoDraft } from "@/mocks/draft";
import { demoGraphElements } from "@/mocks/graphElements";
import { demoProvenance } from "@/mocks/provenance";

const model = memoryModel(demoGraphElements, demoDraft, "Agenda for Thu 17 Dec");

describe("the shared memory as a map", () => {
  it("lists every source with its facts, and every fact numbered with its source and agent", () => {
    expect(model.sources.map((source) => [source.label, source.factIds.length])).toEqual(
      demoGraphElements.nodes
        .filter((node) => node.kind === "source")
        .map((node) => [node.label, demoGraphElements.edges.filter((edge) => edge.target === node.id).length]),
    );
    expect(model.facts).toHaveLength(12);
    expect(model.facts[0]).toMatchObject({
      number: 1,
      label: "#14 Fix SSE reconnect",
      agent: "project",
      sourceId: "src-gitlab",
    });
  });

  it("says where each fact was used: the agenda line, the e-mail or the GitLab issue", () => {
    const agenda = model.uses.find((use) => use.kind === "agenda");
    expect(agenda).toMatchObject({ title: "Agenda for Thu 17 Dec" });
    const firstLine = demoDraft.agenda[0];
    const fact = model.facts.find((f) => f.id === firstLine.fact_ids[0]);
    expect(fact?.usedIn).toContainEqual({ useId: agenda?.id, line: 1 });
    expect(model.uses.filter((use) => use.kind === "email")).toHaveLength(demoDraft.emails.length);
    expect(model.uses.filter((use) => use.kind === "issue")).toHaveLength(demoDraft.issues.length);
  });

  it("keeps facts nobody used yet in their own place, for later runs", () => {
    const used = new Set(
      [...demoDraft.agenda, ...demoDraft.emails, ...demoDraft.issues].flatMap((item) => item.fact_ids),
    );
    const unused = model.facts.filter((fact) => !used.has(fact.id)).map((fact) => fact.id);
    expect(model.facts.filter((fact) => fact.usedIn.length === 0).map((fact) => fact.id)).toEqual(unused);
    expect(model.uses.at(-1)).toMatchObject({ kind: "none", factIds: unused });
  });

  it("has no uses before the draft exists, and every fact waits for later", () => {
    const early = memoryModel(demoGraphElements, null, "Agenda");
    expect(early.uses.filter((use) => use.kind !== "none")).toEqual([]);
    expect(early.facts.every((fact) => fact.usedIn.length === 0)).toBe(true);
  });
});

describe("a fact's path", () => {
  it("lights the fact, its source and everything that used it", () => {
    const fact = model.facts[0];
    const chain = chainOf(model, fact.id);
    expect(chain.has(fact.id)).toBe(true);
    expect(chain.has("src-gitlab")).toBe(true);
    for (const use of fact.usedIn) expect(chain.has(use.useId)).toBe(true);
    expect(chain.has("src-arxiv")).toBe(false);
  });

  it("starts on the first fact that made it into the draft", () => {
    expect(model.facts.find((fact) => fact.id === defaultFact(model))?.usedIn.length).toBeGreaterThan(0);
    expect(defaultFact(memoryModel({ nodes: [], edges: [] }, null, "Agenda"))).toBeNull();
  });

  it("shows one agent's facts with only their sources and uses", () => {
    const research = onlyAgent(model, "research");
    expect(research.facts.map((fact) => fact.agent)).toEqual(["research", "research"]);
    expect(research.sources.map((source) => source.id)).toEqual(["src-arxiv"]);
    expect(onlyAgent(model, null)).toBe(model);
  });
});

describe("the replay", () => {
  it("runs from the first fact found to the last and shows only what existed then", () => {
    const window = replayWindow(model.facts, demoProvenance);
    expect(window).not.toBeNull();
    if (!window) return;
    expect(Date.parse(window.start)).toBeLessThan(Date.parse(window.end));
    expect(visibleAt(model.facts, demoProvenance, window.start).size).toBeGreaterThan(0);
    expect(visibleAt(model.facts, demoProvenance, window.end).size).toBe(12);
    expect(visibleAt(model.facts, demoProvenance, null).size).toBe(12);
  });
});
