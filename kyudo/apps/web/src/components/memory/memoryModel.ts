// Owner: M01 Shiv
/**
 * The shared memory of a run as a map that reads left to right like an answer to "where did
 * this come from?": the sources, the facts taken from them, and where each fact was used (an
 * agenda line, an e-mail, a GitLab issue, or nowhere yet). Pure functions, so the page and the
 * tests share one truth.
 */
import type { AgentName, Draft, GraphEdge, GraphNode, Provenance } from "@/lib/contracts";

export interface MemorySource {
  id: string;
  label: string;
  /** The agents whose facts came from here. */
  agents: AgentName[];
  factIds: string[];
}

export interface FactUse {
  useId: string;
  /** The agenda line (from 1); null for an e-mail or an issue. */
  line: number | null;
}

export interface MemoryFact {
  id: string;
  /** Its number in this memory, from 1. */
  number: number;
  label: string;
  agent: AgentName | null;
  sourceId: string | null;
  usedIn: FactUse[];
}

export interface MemoryUse {
  id: string;
  kind: "agenda" | "email" | "issue" | "none";
  title: string;
  factIds: string[];
}

export interface MemoryModel {
  sources: MemorySource[];
  facts: MemoryFact[];
  uses: MemoryUse[];
}

const NOT_USED = "use-none";

/** Builds the map from the run's graph and, once it exists, its draft. */
export function memoryModel(
  elements: { nodes: GraphNode[]; edges: GraphEdge[] },
  draft: Draft | null,
  agendaTitle: string,
): MemoryModel {
  const sourceOf = new Map(elements.edges.map((edge) => [edge.source, edge.target]));
  const factNodes = elements.nodes.filter((node) => node.kind === "fact");

  const uses: MemoryUse[] = [];
  const usedIn = new Map<string, FactUse[]>();
  const record = (factId: string, use: FactUse) => usedIn.set(factId, [...(usedIn.get(factId) ?? []), use]);
  if (draft) {
    if (draft.agenda.length > 0) {
      const id = "use-agenda";
      uses.push({
        id,
        kind: "agenda",
        title: agendaTitle,
        factIds: unique(draft.agenda.flatMap((item) => item.fact_ids)),
      });
      draft.agenda.forEach((item, index) =>
        item.fact_ids.forEach((factId) => record(factId, { useId: id, line: index + 1 })),
      );
    }
    for (const mail of draft.emails) {
      uses.push({ id: `use-${mail.id}`, kind: "email", title: mail.subject, factIds: unique(mail.fact_ids) });
      mail.fact_ids.forEach((factId) => record(factId, { useId: `use-${mail.id}`, line: null }));
    }
    for (const issue of draft.issues) {
      uses.push({ id: `use-${issue.id}`, kind: "issue", title: issue.title, factIds: unique(issue.fact_ids) });
      issue.fact_ids.forEach((factId) => record(factId, { useId: `use-${issue.id}`, line: null }));
    }
  }

  const facts: MemoryFact[] = factNodes.map((node, index) => ({
    id: node.id,
    number: index + 1,
    label: node.label,
    agent: node.agent ?? null,
    sourceId: sourceOf.get(node.id) ?? null,
    usedIn: usedIn.get(node.id) ?? [],
  }));
  const unused = facts.filter((fact) => fact.usedIn.length === 0).map((fact) => fact.id);
  uses.push({ id: NOT_USED, kind: "none", title: "Not used yet", factIds: unused });

  const sources: MemorySource[] = elements.nodes
    .filter((node) => node.kind === "source")
    .map((node) => {
      const own = facts.filter((fact) => fact.sourceId === node.id);
      return {
        id: node.id,
        label: node.label,
        agents: unique(own.flatMap((fact) => (fact.agent ? [fact.agent] : []))),
        factIds: own.map((fact) => fact.id),
      };
    });

  return { sources, facts, uses };
}

/** The ids on one fact's path: the fact, its source, and everything that used it. */
export function chainOf(model: MemoryModel, factId: string | null): Set<string> {
  const fact = model.facts.find((f) => f.id === factId);
  if (!fact) return new Set();
  const chain = new Set([fact.id, ...fact.usedIn.map((use) => use.useId)]);
  if (fact.sourceId) chain.add(fact.sourceId);
  if (fact.usedIn.length === 0) chain.add(NOT_USED);
  return chain;
}

/** The fact the page opens on: the first one that made it into the draft, else the first one. */
export function defaultFact(model: MemoryModel): string | null {
  return (model.facts.find((fact) => fact.usedIn.length > 0) ?? model.facts[0])?.id ?? null;
}

/** Only one agent's facts, with only their sources and uses; null means every agent. */
export function onlyAgent(model: MemoryModel, agent: AgentName | null): MemoryModel {
  if (agent === null) return model;
  const facts = model.facts.filter((fact) => fact.agent === agent);
  const kept = new Set(facts.map((fact) => fact.id));
  return {
    facts,
    sources: model.sources
      .map((source) => ({ ...source, factIds: source.factIds.filter((id) => kept.has(id)) }))
      .filter((source) => source.factIds.length > 0),
    uses: model.uses
      .map((use) => ({ ...use, factIds: use.factIds.filter((id) => kept.has(id)) }))
      .filter((use) => use.factIds.length > 0),
  };
}

/** From the first fact found to the last one, for the replay; null without times. */
export function replayWindow(
  facts: MemoryFact[],
  provenance: Record<string, Provenance>,
): { start: string; end: string } | null {
  const times = facts
    .flatMap((fact) => (provenance[fact.id] ? [provenance[fact.id].retrieved_at] : []))
    .sort((a, b) => Date.parse(a) - Date.parse(b));
  if (times.length === 0 || times[0] === times.at(-1)) return null;
  return { start: times[0], end: times.at(-1) ?? times[0] };
}

/** The facts that existed at this moment; null (no replay) means all of them. */
export function visibleAt(
  facts: MemoryFact[],
  provenance: Record<string, Provenance>,
  moment: string | null,
): Set<string> {
  if (moment === null) return new Set(facts.map((fact) => fact.id));
  const now = Date.parse(moment);
  return new Set(
    facts
      .filter((fact) => !provenance[fact.id] || Date.parse(provenance[fact.id].retrieved_at) <= now)
      .map((fact) => fact.id),
  );
}

function unique<T>(values: T[]): T[] {
  return [...new Set(values)];
}
