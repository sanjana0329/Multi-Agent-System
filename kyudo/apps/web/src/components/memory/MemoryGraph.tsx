"use client";

// Owner: M01 Shiv
/**
 * The shared memory as a graph: the run in the middle, then the drafts, then the facts, then the
 * sources. In 3D where the browser can (three.js loads only then); without WebGL, or for someone
 * who prefers less motion, the same rings as a flat drawing. Facts can be chosen in both.
 */
import dynamic from "next/dynamic";
import type { JSX, KeyboardEvent } from "react";
import { KyudoBot } from "@/components/brand/KyudoBot";
import { agentHue } from "@/components/brand/agentHue";
import { type GraphLayout, RINGS } from "@/components/memory/graphLayout";
import { useDraw3D } from "@/lib/hooks/useDraw3D";

const MemoryGraph3D = dynamic(() => import("@/components/memory/MemoryGraph3D").then((m) => m.MemoryGraph3D), {
  ssr: false,
});

export interface MemoryGraphProps {
  layout: GraphLayout;
  onSelect: (factId: string) => void;
}

export function MemoryGraph({ layout, onSelect }: MemoryGraphProps): JSX.Element {
  const draw3D = useDraw3D();
  return (
    <div className="relative h-[34rem] lg:h-full lg:min-h-[30rem]">
      {draw3D ? (
        <MemoryGraph3D layout={layout} onSelect={onSelect} />
      ) : (
        <FlatGraph layout={layout} onSelect={onSelect} />
      )}
      <p className="pointer-events-none absolute bottom-4 left-5 max-w-[19rem] text-[13px] text-muted sm:left-9">
        {draw3D
          ? "Cubes are sources, numbered spheres are facts, the labels around the robot are drafts. Drag to turn."
          : "Squares are sources, numbered circles are facts, the labels around the robot are drafts."}
      </p>
    </div>
  );
}

/** Pixels per scene unit in the flat drawing, and its middle. */
const FLAT = { scale: 46, width: 1000, height: 640, x: 500, y: 320 };
const flat = (deg: number, radius: number) => {
  const rad = (deg * Math.PI) / 180;
  return { x: FLAT.x + radius * FLAT.scale * Math.cos(rad), y: FLAT.y + radius * FLAT.scale * Math.sin(rad) };
};

function FlatGraph({ layout, onSelect }: MemoryGraphProps): JSX.Element {
  const uses = new Map(layout.uses.map((use) => [use.id, flat(use.deg, RINGS.uses)]));
  const facts = new Map(layout.facts.map((fact) => [fact.id, flat(fact.deg, RINGS.facts)]));
  const sources = new Map(layout.sources.map((source) => [source.id, flat(source.deg, RINGS.sources)]));
  const place = (key: string) => {
    const [kind, id] = [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)];
    return (kind === "u" ? uses : kind === "f" ? facts : sources).get(id) ?? { x: FLAT.x, y: FLAT.y };
  };
  const press = (factId: string) => (event: KeyboardEvent) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelect(factId);
    }
  };

  // Edge ends in the flat drawing: the run, a draft, a fact or a source.
  const lines = [
    ...layout.uses.map((use) => ({
      key: `run>${use.id}`,
      a: { x: FLAT.x, y: FLAT.y },
      b: place(`u:${use.id}`),
      lit: use.lit,
      dashed: false,
    })),
    ...layout.edges
      .filter((edge) => edge.kind !== "draft")
      .map((edge) => {
        const [from, to] = edge.key.split(">");
        const fromKey = edge.kind === "found" ? `s:${from}` : `f:${from}`;
        const toKey = edge.kind === "found" ? `f:${to}` : `u:${to}`;
        return { key: edge.key, a: place(fromKey), b: place(toKey), lit: edge.lit, dashed: edge.dashed };
      }),
  ];

  return (
    <div className="absolute inset-0">
      <svg
        viewBox={`0 0 ${FLAT.width} ${FLAT.height}`}
        className="size-full"
        role="group"
        aria-label="Facts in the graph"
      >
        {[RINGS.uses, RINGS.facts, RINGS.sources].map((radius) => (
          <circle key={radius} cx={FLAT.x} cy={FLAT.y} r={radius * FLAT.scale} className="fill-none stroke-line" />
        ))}
        {lines.map((line) => (
          <path
            key={line.key}
            d={`M${line.a.x} ${line.a.y}L${line.b.x} ${line.b.y}`}
            className={[
              "fill-none",
              line.lit ? "stroke-ink [stroke-width:2.6]" : "stroke-line [stroke-width:1.5]",
              line.dashed ? "[stroke-dasharray:5_5]" : "",
            ].join(" ")}
          />
        ))}
        {layout.sources.map((source) => {
          const at = place(`s:${source.id}`);
          const right = at.x >= FLAT.x - 5;
          return (
            <g key={source.id} className={source.lit ? "" : "opacity-45"}>
              <rect
                x={at.x - 7}
                y={at.y - 7}
                width="14"
                height="14"
                rx="3"
                className={agentHue(source.agent ?? "coordinator").fill}
              />
              <text
                x={at.x + (right ? 14 : -14)}
                y={at.y + 4}
                textAnchor={right ? "start" : "end"}
                className="fill-muted text-[12.5px]"
              >
                {source.label}
              </text>
            </g>
          );
        })}
        {layout.facts.map((fact) => {
          const at = place(`f:${fact.id}`);
          const right = at.x >= FLAT.x - 5;
          return (
            <g
              key={fact.id}
              role="button"
              tabIndex={0}
              aria-pressed={fact.lit}
              aria-label={`Fact ${fact.number}: ${fact.label}`}
              onClick={() => onSelect(fact.id)}
              onKeyDown={press(fact.id)}
              className={`cursor-pointer outline-none focus-visible:[&>circle:first-child]:stroke-coral ${fact.lit ? "" : "opacity-60 hover:opacity-100"}`}
            >
              <circle
                cx={at.x}
                cy={at.y}
                r="19"
                className={`${agentHue(fact.agent ?? "coordinator").fill} stroke-transparent [stroke-width:3]`}
              />
              <circle cx={at.x} cy={at.y} r="15" className="fill-ink" />
              <text x={at.x} y={at.y + 4.5} textAnchor="middle" className="fill-on-ink text-[13px] font-semibold">
                {fact.number}
              </text>
              <text
                x={at.x + (right ? 26 : -26)}
                y={at.y + 4}
                textAnchor={right ? "start" : "end"}
                className={`text-[12.5px] ${fact.lit ? "fill-ink font-semibold" : "fill-muted"}`}
              >
                {fact.label}
              </text>
            </g>
          );
        })}
        {layout.uses.map((use) => {
          const at = place(`u:${use.id}`);
          const width = use.label.length * 7.4 + 24;
          return (
            <g key={use.id} className={use.lit ? "" : "opacity-60"}>
              <rect
                x={at.x - width / 2}
                y={at.y - 14}
                width={width}
                height="28"
                rx="14"
                className={[
                  "fill-card",
                  use.lit ? "stroke-ink [stroke-width:2]" : "stroke-line",
                  use.kind === "none" ? "[stroke-dasharray:4_4]" : "",
                ].join(" ")}
              />
              <text x={at.x} y={at.y + 5} textAnchor="middle" className="fill-ink font-heading text-[14px] font-medium">
                {use.label}
              </text>
            </g>
          );
        })}
        <circle cx={FLAT.x} cy={FLAT.y} r="30" className="fill-canvas stroke-coral [stroke-width:2]" />
      </svg>
      {/* The robot sits on the run in the middle of the rings. */}
      <div className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2">
        <KyudoBot size={30} />
      </div>
    </div>
  );
}
