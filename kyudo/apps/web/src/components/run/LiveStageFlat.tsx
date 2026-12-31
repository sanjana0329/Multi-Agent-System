"use client";
// Owner: M01 Shiv
/**
 * The run's live stage drawn flat, for phones, for people who asked for less motion and for
 * browsers without WebGL: the robot in the middle, the agents on the same arc as in 3D (the
 * same layout), a line from the robot to each agent once the jobs are out, and a dot on the
 * shared memory ring for every fact found. One drawing that scales as a whole. Decoration
 * only: the trace says it in words.
 */
import clsx from "clsx";
import type { JSX } from "react";
import { AgentIcon } from "@/components/brand/AgentIcon";
import { KyudoBot } from "@/components/brand/KyudoBot";
import { agentHue } from "@/components/brand/agentHue";
import type { LiveStage3DProps } from "@/components/run/LiveStage3D";
import { STAGE, memorySlot, stageLayout } from "@/components/run/stage";

const VIEW = { width: 400, height: 300 };
const ROBOT = { x: 200, y: 88, size: 84 };
const MEMORY = { x: 200, y: 150, rx: 96, ry: 18 };
const AGENT_RADIUS = 18;

/** Scene units to drawing units: x across, nearer agents a little lower. */
const across = (x: number): number => VIEW.width / 2 + (x / (STAGE.reach + 0.6)) * (VIEW.width / 2);
const down = (z: number): number => 206 + ((z - 0.4) / STAGE.depth) * 64;

export function LiveStageFlat({ agents, status, planning, dispatched, pieces }: LiveStage3DProps): JSX.Element {
  const places = stageLayout(agents);
  const robotWidth = (ROBOT.size * 472) / 573;

  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${VIEW.width} ${VIEW.height}`}
      preserveAspectRatio="xMidYMid meet"
      className="size-full"
    >
      {dispatched
        ? agents.map((agent) => {
            const place = places.get(agent);
            if (!place) return null;
            const state = status[agent] ?? "waiting";
            return (
              <line
                key={agent}
                x1={MEMORY.x}
                y1={MEMORY.y}
                x2={across(place.x)}
                y2={down(place.z)}
                strokeWidth={state === "working" ? 2.2 : 1.5}
                strokeDasharray={state === "waiting" ? "4 5" : undefined}
                strokeLinecap="round"
                className={clsx(
                  "stroke-current transition-colors duration-500",
                  state === "waiting" ? "text-line-strong" : agentHue(agent).text,
                  state === "done" && "opacity-50",
                )}
              />
            );
          })
        : null}

      <ellipse cx={MEMORY.x} cy={MEMORY.y} rx={MEMORY.rx} ry={MEMORY.ry} className="fill-sunken stroke-line-strong" />
      {pieces.facts.map((fact, index) => {
        const slot = memorySlot(index);
        const angle = Math.atan2(slot.z, slot.x);
        return (
          <circle
            key={fact.key}
            cx={MEMORY.x + Math.cos(angle) * MEMORY.rx}
            cy={MEMORY.y + Math.sin(angle) * MEMORY.ry}
            r={4.5}
            className={clsx("ky-pop fill-current", agentHue(fact.agent).text)}
          />
        );
      })}

      <circle cx={ROBOT.x} cy={ROBOT.y} r={54} className="fill-coral-tint" />
      <g transform={`translate(${ROBOT.x - robotWidth / 2} ${ROBOT.y - ROBOT.size / 2})`}>
        <KyudoBot size={ROBOT.size} mood={planning ? "thinking" : "idle"} />
      </g>

      {pieces.drafts > 0 ? (
        <g className="text-agent-communication">
          {Array.from({ length: pieces.drafts }, (_, index) => (
            <rect
              key={index}
              x={286 + index * 12}
              y={48 - index * 10}
              width={44}
              height={30}
              rx={3}
              className="fill-card stroke-current"
              strokeWidth={1.5}
            />
          ))}
        </g>
      ) : null}

      {agents.map((agent) => {
        const place = places.get(agent);
        if (!place) return null;
        const state = status[agent] ?? "waiting";
        const x = across(place.x);
        const y = down(place.z);
        return (
          <g key={agent} className={agentHue(agent).text}>
            <circle
              cx={x}
              cy={y}
              r={AGENT_RADIUS}
              strokeWidth={2}
              className={clsx(
                "fill-card transition-colors duration-500",
                state === "waiting" ? "stroke-line-strong" : state === "error" ? "stroke-no-source" : "stroke-current",
              )}
            />
            {/* A nested drawing takes the size of its box: the icon fills exactly 20 × 20. */}
            <svg x={x - 10} y={y - 10} width={20} height={20} overflow="visible">
              <AgentIcon agent={agent} className={state === "waiting" ? "opacity-60" : undefined} />
            </svg>
          </g>
        );
      })}
    </svg>
  );
}
