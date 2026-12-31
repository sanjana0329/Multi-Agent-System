// Owner: M01 Shiv
/**
 * Where everything sits in the shared memory's graph: the run (the robot) in the middle, the
 * drafts on the first ring, the facts on the second (each beside its source) and the sources
 * outside. The chosen fact's path is lit and runs from its source to the run. Pure, so the 3D
 * scene, the flat drawing and the tests share one layout.
 */
import type { MemoryModel } from "@/components/memory/memoryModel";
import type { AgentName } from "@/lib/contracts";

export type Point3 = [number, number, number];

/** Radius of each ring, in scene units. */
export const RINGS = { uses: 3, facts: 4.4, sources: 6 } as const;
/** The run in the middle, a little above the floor of the rings. */
export const CENTRE: Point3 = [0, 0.2, 0];

export interface PlacedUse {
  id: string;
  label: string;
  kind: MemoryModel["uses"][number]["kind"];
  /** Angle on the ring, in degrees (for the flat drawing too). */
  deg: number;
  pos: Point3;
  lit: boolean;
}

export interface PlacedFact {
  id: string;
  number: number;
  label: string;
  agent: AgentName | null;
  sourceId: string | null;
  deg: number;
  pos: Point3;
  lit: boolean;
}

export interface PlacedSource {
  id: string;
  label: string;
  agent: AgentName | null;
  deg: number;
  pos: Point3;
  lit: boolean;
}

export interface PlacedEdge {
  key: string;
  /** draft: run to draft · found: source to fact · used: fact to draft. */
  kind: "draft" | "found" | "used";
  from: Point3;
  to: Point3;
  lit: boolean;
  dashed: boolean;
}

export interface GraphLayout {
  uses: PlacedUse[];
  facts: PlacedFact[];
  sources: PlacedSource[];
  edges: PlacedEdge[];
  /** The lit path, source → fact → draft → run; empty without a chosen fact. */
  path: Point3[];
}

const onRing = (radius: number, deg: number, height: number): Point3 => {
  const rad = (deg * Math.PI) / 180;
  return [radius * Math.cos(rad), height, radius * Math.sin(rad)];
};

/** Cuts a label to fit in the drawing, at a word where it can. */
export function shortLabel(text: string, most: number): string {
  if (text.length <= most) return text;
  // One character more than fits, so a word that ends exactly at the limit is kept whole.
  const room = text.slice(0, most);
  const space = room.lastIndexOf(" ");
  return `${(space > most / 2 ? room.slice(0, space) : room.slice(0, most - 1)).trimEnd()}…`;
}

function useLabel(use: MemoryModel["uses"][number]): string {
  if (use.kind === "none") return "Not used yet";
  if (use.kind === "issue") return shortLabel(`Issue: ${use.title}`, 20);
  return shortLabel(use.title, 20);
}

/** Lays the memory out on its three rings; `selected` lights one fact's path. */
export function graphLayout(model: MemoryModel, selected: string | null): GraphLayout {
  const chosen = model.facts.find((fact) => fact.id === selected) ?? null;
  const litUses = new Set(chosen ? chosen.usedIn.map((use) => use.useId) : []);
  if (chosen && chosen.usedIn.length === 0) litUses.add("use-none");

  // Facts go round in the order of their sources, so each source sits beside its own facts.
  const order = [
    ...model.sources.flatMap((source) => model.facts.filter((fact) => fact.sourceId === source.id)),
    ...model.facts.filter((fact) => !model.sources.some((source) => source.id === fact.sourceId)),
  ];
  const facts: PlacedFact[] = order.map((fact, index) => {
    const deg = -90 + (index * 360) / Math.max(1, order.length) + 15;
    return {
      id: fact.id,
      number: fact.number,
      label: shortLabel(fact.label, 20),
      agent: fact.agent,
      sourceId: fact.sourceId,
      deg,
      pos: onRing(RINGS.facts, deg, index % 2 ? 0.65 : -0.55),
      lit: fact.id === chosen?.id,
    };
  });

  const sources: PlacedSource[] = model.sources.map((source, index) => {
    const own = facts.filter((fact) => fact.sourceId === source.id).map((fact) => (fact.deg * Math.PI) / 180);
    const deg = own.length
      ? (Math.atan2(
          own.reduce((sum, a) => sum + Math.sin(a), 0),
          own.reduce((sum, a) => sum + Math.cos(a), 0),
        ) *
          180) /
          Math.PI +
        8
      : index * 90;
    return {
      id: source.id,
      label: source.label,
      agent: source.agents[0] ?? null,
      deg,
      pos: onRing(RINGS.sources, deg, index % 2 ? 1.45 : -1.2),
      lit: chosen?.sourceId === source.id,
    };
  });

  const shownUses = model.uses.filter((use) => use.kind !== "none" || use.factIds.length > 0);
  const uses: PlacedUse[] = shownUses.map((use, index) => {
    const deg = 20 + (index * 360) / Math.max(1, shownUses.length);
    return {
      id: use.id,
      label: useLabel(use),
      kind: use.kind,
      deg,
      pos: onRing(RINGS.uses, deg, 0.2),
      lit: litUses.has(use.id),
    };
  });

  const usePos = new Map(uses.map((use) => [use.id, use]));
  const sourcePos = new Map(sources.map((source) => [source.id, source]));
  const edges: PlacedEdge[] = uses.map((use) => ({
    key: `run>${use.id}`,
    kind: "draft",
    from: CENTRE,
    to: use.pos,
    lit: use.lit,
    dashed: false,
  }));
  for (const fact of facts) {
    const source = fact.sourceId ? sourcePos.get(fact.sourceId) : undefined;
    if (source) {
      edges.push({
        key: `${source.id}>${fact.id}`,
        kind: "found",
        from: source.pos,
        to: fact.pos,
        lit: fact.lit,
        dashed: false,
      });
    }
    const usedIn = model.facts.find((f) => f.id === fact.id)?.usedIn ?? [];
    const targets = usedIn.length > 0 ? [...new Set(usedIn.map((use) => use.useId))] : ["use-none"];
    for (const target of targets) {
      const use = usePos.get(target);
      if (!use) continue;
      edges.push({
        key: `${fact.id}>${use.id}`,
        kind: "used",
        from: fact.pos,
        to: use.pos,
        lit: fact.lit && use.lit,
        dashed: target === "use-none",
      });
    }
  }

  let path: Point3[] = [];
  const litFact = facts.find((fact) => fact.lit);
  if (litFact) {
    const source = litFact.sourceId ? sourcePos.get(litFact.sourceId) : undefined;
    const firstUse = uses.find((use) => use.lit);
    path = [...(source ? [source.pos] : []), litFact.pos, ...(firstUse ? [firstUse.pos] : []), CENTRE];
  }

  return { uses, facts, sources, edges, path };
}
