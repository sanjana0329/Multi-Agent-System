"use client";
// Owner: M09 Tirth · Phase 3
/**
 * Live knowledge-graph view: every fact joined to the source it was derived from.
 * Where the browser can (WebGL, no wish for less motion) the drawing is 3D (GraphScene3D,
 * loaded only then). Otherwise it has two calm columns, facts grouped by source and each source level with
 * its facts, so lines never cross and labels never overlap on a projector. Beside it the
 * same facts as a list, for keyboards, screen readers and narrow screens.
 */
import clsx from "clsx";
import type { Core, ElementDefinition, EventObject, LayoutOptions, StylesheetJsonBlock } from "cytoscape";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type JSX } from "react";
import CytoscapeComponent from "react-cytoscapejs";
import { layoutGraph3D } from "@/components/graph/graph3d";
import { EmptyState } from "@/components/ui/states";
import type { GraphEdge, GraphNode } from "@/lib/contracts";
import { agentLabel } from "@/lib/format";
import { useDraw3D } from "@/lib/hooks/useDraw3D";

/** three.js is large: it loads only in browsers that draw in 3D. */
const GraphScene3D = dynamic(() => import("@/components/graph/GraphScene3D").then((module) => module.GraphScene3D), {
  ssr: false,
});

export interface KnowledgeGraphViewProps {
  /** Fact and source nodes with their wasDerivedFrom edges. */
  elements: { nodes: GraphNode[]; edges: GraphEdge[] };
  /** Called with the fact id when a fact is chosen (opens Why?). */
  onSelect: (factId: string) => void;
}

/** Vertical distance between two facts: room for one projector-size label. */
const ROW_HEIGHT = 52;
/** Horizontal distance from the fact column to the source column. */
const COLUMN_GAP = 220;
/** Label size in px at zoom 1: readable from the back of a seminar room. */
const LABEL_SIZE = 18;
/** Space around the drawing inside its frame. */
const FRAME_PADDING = 32;

/** Preset positions come from `drawingElements`; fit never zooms past 1 (see maxZoom). */
const LAYOUT: LayoutOptions = { name: "preset", fit: true, padding: FRAME_PADDING };

/** Design tokens the canvas needs as real values (a canvas cannot use CSS classes). */
interface Palette {
  ink: string;
  muted: string;
  lineStrong: string;
  card: string;
  coral: string;
  font: string;
}

function readPalette(): Palette {
  const root = typeof document === "undefined" ? null : getComputedStyle(document.documentElement);
  const token = (name: string): string => root?.getPropertyValue(name).trim() ?? "";
  return {
    ink: token("--ky-ink"),
    muted: token("--ky-grey"),
    lineStrong: token("--ky-border-strong"),
    card: token("--ky-card"),
    coral: token("--ky-coral"),
    font: token("--ky-font-body"),
  };
}

/** Facts are open rings, sources solid squares; coral marks only the chosen fact. */
function graphStyle(palette: Palette): StylesheetJsonBlock[] {
  return [
    {
      selector: "node",
      style: {
        label: "data(label)",
        "font-family": palette.font,
        "font-size": LABEL_SIZE,
        color: palette.ink,
        "text-valign": "center",
        width: 14,
        height: 14,
        "background-color": palette.ink,
        "overlay-opacity": 0,
      },
    },
    {
      selector: 'node[kind = "fact"]',
      style: {
        "background-color": palette.card,
        "border-width": 2,
        "border-color": palette.ink,
        "text-halign": "left",
        "text-margin-x": -12,
      },
    },
    {
      selector: 'node[kind = "source"]',
      style: {
        shape: "round-rectangle",
        width: 16,
        height: 16,
        "text-halign": "right",
        "text-margin-x": 12,
        "font-weight": 600,
      },
    },
    {
      selector: "edge",
      style: {
        width: 1.5,
        "line-color": palette.lineStrong,
        "curve-style": "taxi",
        "taxi-direction": "horizontal",
        "taxi-turn": "50%",
      },
    },
    { selector: "node.is-hovered", style: { "border-width": 3 } },
    { selector: "edge.is-hovered", style: { "line-color": palette.muted, width: 2 } },
    { selector: "node.is-selected", style: { "background-color": palette.coral, "border-color": palette.coral } },
    { selector: "edge.is-selected", style: { "line-color": palette.coral, width: 2 } },
  ];
}

/** Highlight class of a fact and its edge: chosen wins over hovered. */
function stateClass(factId: string, hoveredId: string | null, selectedId: string | null): string {
  if (factId === selectedId) return "is-selected";
  if (factId === hoveredId) return "is-hovered";
  return "";
}

/** Cytoscape elements with fixed positions: facts in one column grouped by source, sources beside them. */
function drawingElements(
  elements: KnowledgeGraphViewProps["elements"],
  hoveredId: string | null,
  selectedId: string | null,
): ElementDefinition[] {
  const sourceOf = new Map(elements.edges.map((edge) => [edge.source, edge.target]));
  const sources = elements.nodes.filter((node) => node.kind === "source");
  const sourceRank = new Map(sources.map((source, index) => [source.id, index]));
  const rank = (fact: GraphNode): number => sourceRank.get(sourceOf.get(fact.id) ?? "") ?? sources.length;
  const facts = elements.nodes.filter((node) => node.kind === "fact").sort((a, b) => rank(a) - rank(b));
  const factY = new Map(facts.map((fact, row) => [fact.id, row * ROW_HEIGHT]));

  // A source sits level with the middle of its facts; one without facts goes below the list.
  const sourceY = (sourceId: string, index: number): number => {
    const rows = facts.filter((fact) => sourceOf.get(fact.id) === sourceId).map((fact) => factY.get(fact.id) ?? 0);
    if (rows.length === 0) return (facts.length + index) * ROW_HEIGHT;
    return rows.reduce((sum, y) => sum + y, 0) / rows.length;
  };

  const known = new Set(elements.nodes.map((node) => node.id));
  return [
    ...facts.map((fact): ElementDefinition => ({
      group: "nodes",
      data: { ...fact },
      position: { x: 0, y: factY.get(fact.id) ?? 0 },
      classes: stateClass(fact.id, hoveredId, selectedId),
    })),
    ...sources.map((source, index): ElementDefinition => ({
      group: "nodes",
      data: { ...source },
      position: { x: COLUMN_GAP, y: sourceY(source.id, index) },
    })),
    // An edge to a node that is not (yet) in the list would make Cytoscape throw.
    ...elements.edges
      .filter((edge) => known.has(edge.source) && known.has(edge.target))
      .map((edge): ElementDefinition => ({
        group: "edges",
        data: { ...edge },
        classes: stateClass(edge.source, hoveredId, selectedId),
      })),
  ];
}

/** "1 fact", "12 facts". */
function count(amount: number, word: string): string {
  return `${amount} ${word}${amount === 1 ? "" : "s"}`;
}

/** Facts per agent, agents in the order they first appear, facts in their given order. */
function groupByAgent(facts: GraphNode[]): [string, GraphNode[]][] {
  const groups = new Map<string, GraphNode[]>();
  for (const fact of facts) {
    const agent = fact.agent ?? "unknown";
    groups.set(agent, [...(groups.get(agent) ?? []), fact]);
  }
  return [...groups.entries()];
}

/** The fact id of a tapped or hovered node, or null for a source. */
function factIdOf(event: EventObject): string | null {
  return event.target.data("kind") === "fact" ? String(event.target.data("id")) : null;
}

export function KnowledgeGraphView(props: KnowledgeGraphViewProps): JSX.Element {
  const { elements, onSelect } = props;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const coreRef = useRef<Core | null>(null);
  const onSelectRef = useRef(onSelect);
  const idPrefix = useId();

  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  const stylesheet = useMemo(() => graphStyle(readPalette()), []);
  const drawing = useMemo(() => drawingElements(elements, hoveredId, selectedId), [elements, hoveredId, selectedId]);
  const draw3D = useDraw3D();
  const layout3D = useMemo(() => (draw3D ? layoutGraph3D(elements) : null), [draw3D, elements]);

  const choose = useCallback((factId: string) => {
    setSelectedId(factId);
    onSelectRef.current(factId);
  }, []);

  // react-cytoscapejs calls this on every render; listeners are added once per graph.
  const attach = useCallback(
    (core: Core) => {
      if (coreRef.current === core) return;
      coreRef.current = core;
      core.on("tap", "node", (event: EventObject) => {
        const factId = factIdOf(event);
        if (factId !== null) choose(factId);
      });
      core.on("mouseover", "node", (event: EventObject) => setHoveredId(factIdOf(event)));
      core.on("mouseout", "node", () => setHoveredId(null));
      core.on("resize", () => core.fit(undefined, FRAME_PADDING));
    },
    [choose],
  );

  // New facts arrive while the run is live: frame the whole drawing again.
  useEffect(() => {
    coreRef.current?.fit(undefined, FRAME_PADDING);
  }, [elements]);

  if (elements.nodes.length === 0) {
    return (
      <EmptyState title="No facts in the shared memory yet">
        Each fact appears here as soon as an agent finds it, joined to its source.
      </EmptyState>
    );
  }

  const labels = new Map(elements.nodes.map((node) => [node.id, node.label]));
  const facts = elements.nodes.filter((node) => node.kind === "fact");
  const sourceCount = elements.nodes.length - facts.length;
  const sourcesOf = (factId: string): string =>
    elements.edges
      .filter((edge) => edge.source === factId)
      .map((edge) => labels.get(edge.target) ?? edge.target)
      .join(", ");
  return (
    <section aria-label="Knowledge graph" className="rounded-md border border-line bg-card">
      <p className="border-b border-line px-6 py-4 font-heading text-xl text-ink">
        {`${count(facts.length, "fact")} from ${count(sourceCount, "source")}`}
      </p>
      <div className="grid md:grid-cols-[minmax(0,1fr)_20rem]">
        <div aria-hidden="true" className={clsx("hidden h-[42rem] md:block", hoveredId !== null && "cursor-pointer")}>
          {layout3D ? (
            <GraphScene3D
              layout={layout3D}
              focusId={hoveredId ?? selectedId}
              onFocus={setHoveredId}
              onSelect={choose}
            />
          ) : (
            <CytoscapeComponent
              elements={drawing}
              stylesheet={stylesheet}
              layout={LAYOUT}
              cy={attach}
              maxZoom={1}
              userZoomingEnabled={false}
              userPanningEnabled={false}
              boxSelectionEnabled={false}
              autoungrabify
              autounselectify
              className="size-full"
            />
          )}
        </div>
        <div className="md:max-h-[42rem] md:overflow-y-auto md:border-l md:border-line">
          {groupByAgent(facts).map(([agent, agentFacts]) => {
            const headingId = `${idPrefix}-${agent}`;
            return (
              <div key={agent} className="border-b border-line last:border-b-0">
                <p id={headingId} className="px-5 pt-4 pb-1 text-sm font-medium text-muted">
                  {`${agentLabel(agent)} found ${count(agentFacts.length, "fact")}`}
                </p>
                <ul aria-labelledby={headingId} className="pb-2">
                  {agentFacts.map((fact) => {
                    const sources = sourcesOf(fact.id);
                    const chosen = fact.id === selectedId;
                    return (
                      <li key={fact.id}>
                        <button
                          type="button"
                          aria-current={chosen ? "true" : undefined}
                          onClick={() => choose(fact.id)}
                          onMouseEnter={() => setHoveredId(fact.id)}
                          onMouseLeave={() => setHoveredId(null)}
                          onFocus={() => setHoveredId(fact.id)}
                          onBlur={() => setHoveredId(null)}
                          className={clsx(
                            "press flex min-h-11 w-full flex-col items-start border-l-2 px-5 py-2 text-left transition-colors duration-(--ky-motion-fast) ease-ky hover:bg-canvas",
                            chosen ? "border-coral bg-canvas" : "border-transparent",
                          )}
                        >
                          <span className="text-base text-ink">{fact.label}</span>{" "}
                          <span className={clsx("text-sm", sources ? "text-muted" : "text-no-source")}>
                            {sources ? `from ${sources}` : "No source"}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
