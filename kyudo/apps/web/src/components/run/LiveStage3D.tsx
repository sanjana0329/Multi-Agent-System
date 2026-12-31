"use client";
// Owner: M01 Shiv
/**
 * The run as a small 3D stage: the Kyudo robot (the Coordinator) in the middle, its agents as
 * soft glossy orbs on an arc in front of it. Once the plan is made, a line draws out to every
 * agent; while an agent works, its line flows and a ring turns round it, and the robot looks
 * from one busy agent to the next. Every fact an agent finds flies to the shared memory ring
 * round the robot's feet and keeps circling there. The drafted e-mails float by the robot, and
 * a line the Evidence Checker takes out falls away from them in red. Labels are pills over the
 * drawing. Decoration only: the trace beside it says all of this in words.
 */
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import clsx from "clsx";
import { type JSX, type RefObject, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Line2 } from "three/addons/lines/Line2.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { KyudoRobot } from "@/components/brand/KyudoBot3D";
import { agentHue } from "@/components/brand/agentHue";
import type { Gaze } from "@/components/brand/bot3d";
import { ProgressIcon } from "@/components/run/ProgressIcon";
import { STAGE, type StagePieces, type StagePoint, gazeAt, memorySlot, stageLayout } from "@/components/run/stage";
import type { StepState } from "@/components/run/trace";
import type { RunEvent } from "@/lib/contracts";
import { agentLabel } from "@/lib/format";

type AgentStatus = RunEvent["status"];
type Labels = RefObject<Map<string, HTMLElement>>;

export interface LiveStage3DProps {
  /** Agents on the arc, left to right. */
  agents: string[];
  /** Where each agent is right now; agents not in here wait. */
  status: Partial<Record<string, AgentStatus>>;
  /** True while the Coordinator is still making the plan. */
  planning: boolean;
  /** True once the plan is made and the jobs are on their way. */
  dispatched: boolean;
  pieces: StagePieces;
}

const ICON: Record<AgentStatus, StepState> = { waiting: "next", working: "active", done: "done", error: "stopped" };
const ORB_RADIUS = 0.3;
const FACT_RADIUS = 0.085;
const ROBOT_LABEL = "coordinator";
const MEMORY_LABEL = "memory";
/** Where the jobs leave the robot: low on its front. */
const SENDER = new THREE.Vector3(0, 0.55, 0.45);
/** Seconds a fact needs from its agent to the ring; seconds between two facts of one agent. */
const FLIGHT = 1.15;
const NEXT_FACT = 0.16;
/** The ring and everything on it turns this many radians per second. */
const MEMORY_TURN = 0.16;

const easeOut = (value: number): number => 1 - (1 - Math.min(1, Math.max(0, value))) ** 3;

/** Token colours as real values: WebGL cannot use CSS classes. */
interface Palette {
  line: THREE.Color;
  sunken: THREE.Color;
  card: THREE.Color;
  noSource: THREE.Color;
  /** Each agent's own hue. */
  hue: Map<string, THREE.Color>;
}

function readPalette(agents: string[]): Palette {
  const css = getComputedStyle(document.documentElement);
  const token = (name: string): string => css.getPropertyValue(name).trim();
  return {
    line: new THREE.Color(token("--ky-border-strong")),
    sunken: new THREE.Color(token("--ky-sunken")),
    card: new THREE.Color(token("--ky-card")),
    noSource: new THREE.Color(token("--ky-no-source")),
    hue: new Map(agents.map((agent) => [agent, new THREE.Color(token(agentHue(agent).token))])),
  };
}

/** A ref callback that keeps each label element findable by its name. */
function keep(labels: Labels, id: string): (element: HTMLElement | null) => void {
  return (element) => {
    if (element) labels.current.set(id, element);
    else labels.current.delete(id);
  };
}

export function LiveStage3D(props: LiveStage3DProps): JSX.Element {
  const frame = useRef<HTMLDivElement>(null);
  const labels = useRef(new Map<string, HTMLElement>());
  const [inView, setInView] = useState(true);

  // Draw only while the stage can be seen.
  useEffect(() => {
    const element = frame.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    const watcher = new IntersectionObserver(([entry]) => setInView(entry?.isIntersecting ?? true));
    watcher.observe(element);
    return () => watcher.disconnect();
  }, []);

  return (
    <div ref={frame} aria-hidden="true" className="relative size-full">
      <Canvas
        flat
        dpr={[1, 1.75]}
        frameloop={inView ? "always" : "never"}
        camera={{ fov: 32, position: [0, 3.6, 13.2] }}
        gl={{ antialias: true, alpha: true }}
        onCreated={({ camera }) => camera.lookAt(0, -0.1, 0)}
      >
        <Scene {...props} labels={labels} />
      </Canvas>
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <span
          ref={keep(labels, ROBOT_LABEL)}
          className="absolute top-0 left-0 rounded-chip bg-ink px-3 py-1 text-sm font-medium whitespace-nowrap text-canvas opacity-0 shadow-card"
        >
          Coordinator
        </span>
        <span
          ref={keep(labels, MEMORY_LABEL)}
          className="absolute top-0 left-0 rounded-chip border border-line bg-card/90 px-2.5 py-0.5 text-sm whitespace-nowrap text-muted opacity-0"
        >
          Shared memory
        </span>
        {props.agents.map((agent) => {
          const state = props.status[agent] ?? "waiting";
          return (
            <span
              key={agent}
              ref={keep(labels, agent)}
              className={clsx(
                "absolute top-0 left-0 inline-flex items-center gap-1.5 rounded-chip border bg-card/95 py-0.5 pr-2.5 pl-1.5 text-sm font-medium whitespace-nowrap opacity-0 shadow-card transition-colors duration-500",
                state === "working" ? "border-coral/50 text-ink" : "border-line",
                state === "waiting" ? "text-muted" : "text-ink",
              )}
            >
              <ProgressIcon state={ICON[state]} className="size-3.5" />
              {agentLabel(agent)}
            </span>
          );
        })}
      </div>
    </div>
  );
}

interface SceneProps extends LiveStage3DProps {
  labels: Labels;
}

function Scene({ agents, status, planning, dispatched, pieces, labels }: SceneProps): JSX.Element {
  const { camera, size } = useThree();
  const places = useMemo(() => stageLayout(agents), [agents]);
  const palette = useMemo(() => readPalette(agents), [agents]);
  const look = useRef<Gaze | null>(null);
  const sentAt = useRef<number | null>(null);
  const births = useRef(new Map<string, number>());
  const orbs = useRef(new Map<string, THREE.Mesh>());
  const halos = useRef(new Map<string, THREE.Mesh>());
  const facts = useRef(new Map<string, THREE.Mesh>());
  const drafts = useRef<(THREE.Group | null)[]>([]);
  const fallen = useRef<(THREE.Mesh | null)[]>([]);
  const memory = useRef<THREE.Group>(null);
  const screen = useRef(new THREE.Vector3());

  const parts = useMemo(() => {
    const beams = new Map(
      agents.map((agent) => {
        const place = places.get(agent) ?? { x: 0, y: 0, z: 0 };
        const geometry = new LineGeometry();
        geometry.setPositions([0, 0, 0, place.x - SENDER.x, place.y - SENDER.y, place.z - SENDER.z]);
        const material = new LineMaterial({
          color: palette.line,
          linewidth: 2,
          dashed: true,
          dashSize: 0.16,
          gapSize: 0.12,
          transparent: true,
          opacity: 0,
        });
        const beam = new Line2(geometry, material);
        beam.computeLineDistances();
        beam.position.copy(SENDER);
        beam.scale.setScalar(0.001);
        return [agent, beam] as const;
      }),
    );
    const hueOf = (agent: string): THREE.Color => palette.hue.get(agent) ?? palette.line;
    return {
      beams,
      orb: new THREE.SphereGeometry(ORB_RADIUS, 48, 32),
      halo: new THREE.TorusGeometry(0.54, 0.014, 8, 96),
      fact: new THREE.SphereGeometry(FACT_RADIUS, 20, 14),
      sheet: new THREE.BoxGeometry(0.42, 0.29, 0.025),
      ring: new THREE.TorusGeometry(STAGE.memoryRadius, 0.012, 8, 160),
      disc: new THREE.CircleGeometry(STAGE.memoryRadius + 0.45, 96),
      orbLooks: new Map(
        agents.map((agent) => [
          agent,
          new THREE.MeshPhysicalMaterial({
            color: hueOf(agent).clone(),
            roughness: 0.36,
            clearcoat: 0.7,
            clearcoatRoughness: 0.25,
            transparent: true,
          }),
        ]),
      ),
      haloLooks: new Map(
        agents.map((agent) => [
          agent,
          new THREE.MeshBasicMaterial({ color: hueOf(agent), transparent: true, opacity: 0, depthWrite: false }),
        ]),
      ),
      factLooks: new Map(
        agents.map((agent) => [
          agent,
          new THREE.MeshStandardMaterial({
            color: hueOf(agent),
            emissive: hueOf(agent),
            emissiveIntensity: 0.25,
            roughness: 0.4,
          }),
        ]),
      ),
      paper: new THREE.MeshBasicMaterial({ color: palette.card }),
      fold: new THREE.LineBasicMaterial({ color: hueOf("communication") }),
      foldLines: new THREE.EdgesGeometry(new THREE.BoxGeometry(0.42, 0.29, 0.025)),
      ringLook: new THREE.MeshBasicMaterial({ color: palette.line }),
      discLook: new THREE.MeshBasicMaterial({ color: palette.sunken, transparent: true, opacity: 0.7 }),
      waiting: palette.line.clone().lerp(palette.card, 0.25),
      hueOf,
    };
  }, [agents, places, palette]);

  // Everything made by hand above is freed with the scene.
  useEffect(
    () => () => {
      for (const beam of parts.beams.values()) {
        beam.geometry.dispose();
        beam.material.dispose();
      }
      for (const geometry of [parts.orb, parts.halo, parts.fact, parts.sheet, parts.ring, parts.disc, parts.foldLines])
        geometry.dispose();
      for (const looks of [parts.orbLooks, parts.haloLooks, parts.factLooks])
        for (const material of looks.values()) material.dispose();
      for (const material of [parts.paper, parts.fold, parts.ringLook, parts.discLook]) material.dispose();
    },
    [parts],
  );

  useEffect(() => {
    for (const beam of parts.beams.values()) beam.material.resolution.set(size.width, size.height);
  }, [parts, size]);

  /** Where the draft with this number floats: beside the robot, a little fanned out. */
  function draftPlace(index: number): StagePoint {
    return { x: 1.35 + index * 0.22, y: 2.05 + index * 0.16, z: 0.7 - index * 0.05 };
  }

  /**
   * Pills over the drawing; they stay inside the frame. A positive gap puts the pill that far
   * below the point, a negative one puts it that far above.
   */
  function placeLabel(id: string, at: THREE.Vector3, gap: number, show: number): void {
    const label = labels.current.get(id);
    if (!label) return;
    const point = screen.current.copy(at).project(camera);
    const half = label.offsetWidth / 2 + 6;
    const x = Math.min(size.width - half, Math.max(half, ((point.x + 1) / 2) * size.width));
    const y = ((1 - point.y) / 2) * size.height + (gap >= 0 ? gap : gap - label.offsetHeight);
    label.style.opacity = String(show);
    label.style.transform = `translate3d(${x - label.offsetWidth / 2}px, ${y}px, 0)`;
  }

  const here = new THREE.Vector3();
  const from = new THREE.Vector3();
  const lift = new THREE.Vector3();
  const to = new THREE.Vector3();

  useFrame(({ clock }, delta) => {
    const now = clock.elapsedTime;
    const ease = 1 - Math.exp(-delta * 6);
    if (dispatched && sentAt.current === null) sentAt.current = now;
    const turn = now * MEMORY_TURN;

    // Agents: orb, the ring round a busy one, and the line from the robot.
    const busy: string[] = [];
    agents.forEach((agent, index) => {
      const state = status[agent] ?? "waiting";
      if (state === "working") busy.push(agent);
      const place = places.get(agent);
      const orb = orbs.current.get(agent);
      const skin = parts.orbLooks.get(agent);
      if (!place || !orb || !skin) return;
      const wanted = state === "error" ? palette.noSource : state === "waiting" ? parts.waiting : parts.hueOf(agent);
      skin.color.lerp(wanted, ease);
      skin.opacity += ((dispatched || state !== "waiting" ? 1 : 0.55) - skin.opacity) * ease;
      const pulse = state === "working" ? 1 + Math.sin(now * 4 + index) * 0.05 : state === "waiting" ? 0.8 : 1;
      orb.scale.setScalar(orb.scale.x + (pulse - orb.scale.x) * ease);
      orb.position.set(place.x, place.y + Math.sin(now * 1.2 + index * 0.9) * 0.05, place.z);

      const halo = halos.current.get(agent);
      const haloLook = parts.haloLooks.get(agent);
      if (halo && haloLook) {
        haloLook.opacity += ((state === "working" ? 0.85 : 0) - haloLook.opacity) * ease;
        halo.position.copy(orb.position);
        halo.rotation.set(1.15 + Math.sin(now * 0.7 + index) * 0.2, 0, now * 1.8 + index);
      }

      const beam = parts.beams.get(agent);
      if (beam) {
        const grown = sentAt.current === null ? 0 : easeOut((now - sentAt.current - index * 0.09) / 0.75);
        beam.scale.setScalar(Math.max(0.001, grown));
        const opacity =
          sentAt.current === null
            ? 0
            : state === "working"
              ? 0.95
              : state === "done"
                ? 0.45
                : state === "error"
                  ? 0.6
                  : 0.3;
        beam.material.opacity += (opacity - beam.material.opacity) * ease;
        beam.material.color.lerp(state === "waiting" ? palette.line : wanted, ease);
        if (state === "working") beam.material.dashOffset -= delta * 0.9;
      }
      // The front row is named below its orbs, the back row above, so no name covers an orb.
      placeLabel(agent, here.copy(orb.position), place.y > STAGE.agentHeight ? -20 : 20, 1);
    });

    // The robot looks from one busy agent to the next, else at the drafts, else at you.
    const watched = busy[Math.floor(now / 1.7) % Math.max(1, busy.length)];
    const watchedPlace = watched ? places.get(watched) : undefined;
    look.current = watchedPlace ? gazeAt(watchedPlace) : pieces.drafts > 0 ? gazeAt(draftPlace(0)) : { x: 0, y: 0 };

    // Facts fly from their agent to the memory ring and circle there.
    pieces.facts.forEach((fact, index) => {
      const mesh = facts.current.get(fact.key);
      const place = places.get(fact.agent);
      if (!mesh || !place) return;
      if (!births.current.has(fact.key)) {
        const number = Number(fact.key.split("-").at(-1)) || 0;
        births.current.set(fact.key, now + number * NEXT_FACT);
      }
      const progress = easeOut((now - (births.current.get(fact.key) ?? now)) / FLIGHT);
      const slot = memorySlot(index);
      const angle = Math.atan2(slot.z, slot.x) + turn;
      to.set(Math.cos(angle) * STAGE.memoryRadius, slot.y, Math.sin(angle) * STAGE.memoryRadius);
      from.set(place.x, place.y, place.z);
      lift
        .copy(from)
        .lerp(to, 0.5)
        .setY(Math.max(from.y, to.y) + 1.3);
      // A curve over the top: from the agent, up, down onto the ring.
      const a = 1 - progress;
      mesh.position.set(
        a * a * from.x + 2 * a * progress * lift.x + progress * progress * to.x,
        a * a * from.y + 2 * a * progress * lift.y + progress * progress * to.y,
        a * a * from.z + 2 * a * progress * lift.z + progress * progress * to.z,
      );
      mesh.scale.setScalar(progress <= 0 ? 0.001 : 0.5 + 0.5 * progress);
    });

    // Drafts float in beside the robot; taken-out lines fall from them and fade.
    const writer = places.get("communication") ?? { x: 2, y: STAGE.agentHeight, z: 1 };
    drafts.current.forEach((draft, index) => {
      if (!draft) return;
      const key = `draft-${index}`;
      if (!births.current.has(key)) births.current.set(key, now + index * 0.25);
      const progress = easeOut((now - (births.current.get(key) ?? now)) / 1.2);
      const spot = draftPlace(index);
      draft.position.set(
        writer.x + (spot.x - writer.x) * progress,
        writer.y + (spot.y - writer.y) * progress + Math.sin(now * 1.4 + index) * 0.04 * progress,
        writer.z + (spot.z - writer.z) * progress,
      );
      draft.rotation.set(-0.15, -0.35 + index * 0.1, 0.12 - index * 0.08);
      draft.scale.setScalar(Math.max(0.001, progress));
    });
    fallen.current.forEach((mesh, index) => {
      if (!mesh) return;
      const key = `removed-${index}`;
      if (!births.current.has(key)) births.current.set(key, now + 0.4 + index * 0.3);
      const age = Math.max(0, now - (births.current.get(key) ?? now));
      const spot = draftPlace(Math.min(index, Math.max(0, pieces.drafts - 1)));
      mesh.position.set(spot.x + 0.1 * index, spot.y - 0.2 - 1.6 * age * age, spot.z + 0.15);
      const material = mesh.material as THREE.MeshStandardMaterial;
      material.opacity = Math.max(0, 1 - age / 1.6);
      mesh.visible = material.opacity > 0.01;
    });

    if (memory.current) memory.current.rotation.y = -turn;
    placeLabel(ROBOT_LABEL, here.set(0, STAGE.robotHeight + 1.15, 0), -8, 1);
    placeLabel(MEMORY_LABEL, here.set(STAGE.memoryRadius + 0.95, STAGE.memoryHeight, 0.2), -2, 1);
  });

  return (
    <>
      <group position={[0, STAGE.robotHeight, 0]} scale={STAGE.robotScale}>
        <KyudoRobot mood={planning ? "thinking" : "idle"} look={look} floor={false} />
      </group>

      <group ref={memory} position-y={STAGE.memoryHeight - 0.02}>
        <mesh geometry={parts.disc} material={parts.discLook} rotation-x={-Math.PI / 2} position-y={-0.04} />
        <mesh geometry={parts.ring} material={parts.ringLook} rotation-x={Math.PI / 2} />
      </group>

      {agents.map((agent) => (
        <group key={agent}>
          <primitive object={parts.beams.get(agent) ?? new THREE.Object3D()} />
          <mesh
            ref={(mesh: THREE.Mesh | null) => {
              if (mesh) orbs.current.set(agent, mesh);
              else orbs.current.delete(agent);
            }}
            geometry={parts.orb}
            material={parts.orbLooks.get(agent)}
          />
          <mesh
            ref={(mesh: THREE.Mesh | null) => {
              if (mesh) halos.current.set(agent, mesh);
              else halos.current.delete(agent);
            }}
            geometry={parts.halo}
            material={parts.haloLooks.get(agent)}
          />
        </group>
      ))}

      {pieces.facts.map((fact) => (
        <mesh
          key={fact.key}
          ref={(mesh: THREE.Mesh | null) => {
            if (mesh) facts.current.set(fact.key, mesh);
            else facts.current.delete(fact.key);
          }}
          geometry={parts.fact}
          material={parts.factLooks.get(fact.agent)}
          scale={0.001}
        />
      ))}

      {Array.from({ length: pieces.drafts }, (_, index) => (
        <group
          key={`draft-${index}`}
          ref={(group: THREE.Group | null) => {
            drafts.current[index] = group;
          }}
          scale={0.001}
        >
          <mesh geometry={parts.sheet} material={parts.paper} />
          <lineSegments geometry={parts.foldLines} material={parts.fold} />
        </group>
      ))}

      {Array.from({ length: pieces.removed }, (_, index) => (
        <mesh
          key={`removed-${index}`}
          ref={(mesh: THREE.Mesh | null) => {
            fallen.current[index] = mesh;
          }}
          geometry={parts.fact}
          scale={1.2}
        >
          <meshStandardMaterial color={palette.noSource} roughness={0.4} transparent />
        </mesh>
      ))}
    </>
  );
}
