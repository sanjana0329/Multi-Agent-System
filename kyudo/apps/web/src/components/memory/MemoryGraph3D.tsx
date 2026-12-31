"use client";

// Owner: M01 Shiv
/**
 * The shared memory as a real 3D graph, as on design board A: the Kyudo robot (the run) in the
 * middle, the drafts as labels round it, the facts as spheres in their agent's colour and the
 * sources as cubes, each ring with a faint guide. The chosen path is a thick ink tube with small
 * lights running from the source to the run. It turns slowly; drag to turn it by hand. The
 * labels are HTML laid over the scene; a fact's number is a button, so the keyboard can choose.
 */
import { Canvas, type ThreeEvent, useFrame, useThree } from "@react-three/fiber";
import { type JSX, type RefObject, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { KyudoRobot } from "@/components/brand/KyudoBot3D";
import { type GraphLayout, type Point3, RINGS } from "@/components/memory/graphLayout";
import type { AgentName } from "@/lib/contracts";
import { useTheme } from "@/lib/hooks/useTheme";
import type { Theme } from "@/lib/theme";

export interface MemoryGraph3DProps {
  layout: GraphLayout;
  onSelect: (factId: string) => void;
}

interface Palette {
  paper: string;
  card: string;
  ink: string;
  grey: string;
  line: string;
  wash: string;
  agent: (agent: AgentName | null) => string;
}

function readPalette(_theme: Theme): Palette {
  const css = getComputedStyle(document.documentElement);
  const token = (name: string) => css.getPropertyValue(name).trim();
  return {
    paper: token("--ky-bg"),
    card: token("--ky-card"),
    ink: token("--ky-ink"),
    grey: token("--ky-grey"),
    line: token("--ky-border"),
    wash: token("--ky-coral-tint"),
    agent: (agent) => token(`--ky-agent-${agent ?? "coordinator"}`),
  };
}

/** One label over the scene: where it is in 3D, and whether it belongs to the lit path. */
interface Anchor {
  key: string;
  pos: Point3;
  lit: boolean;
}

/** How far the camera stands from the middle on a wide frame. */
const VIEW_DISTANCE = Math.hypot(7.4, 14.2);

const LABEL = "absolute top-0 left-0 whitespace-nowrap opacity-0 will-change-transform";

export function MemoryGraph3D({ layout, onSelect }: MemoryGraph3DProps): JSX.Element {
  const labels = useRef(new Map<string, HTMLElement>());
  const anchors: Anchor[] = [
    ...layout.uses.map((use) => ({ key: `u:${use.id}`, pos: use.pos, lit: use.lit })),
    ...layout.facts.flatMap((fact) => [
      { key: `n:${fact.id}`, pos: fact.pos, lit: fact.lit },
      { key: `f:${fact.id}`, pos: fact.pos, lit: fact.lit },
    ]),
    ...layout.sources.map((source) => ({ key: `s:${source.id}`, pos: source.pos, lit: source.lit })),
  ];
  const keep = (key: string) => (node: HTMLElement | null) => {
    if (node) labels.current.set(key, node);
    else labels.current.delete(key);
  };
  const tone = (lit: boolean) => (lit ? "font-semibold text-ink" : "text-muted");

  return (
    <div className="absolute inset-0">
      <Canvas
        className="cursor-grab active:cursor-grabbing"
        dpr={[1, 2]}
        gl={{ antialias: true, alpha: true }}
        camera={{ fov: 34, position: [0, 7.4, 14.2], near: 0.1, far: 100 }}
      >
        <Scene layout={layout} anchors={anchors} labels={labels} onSelect={onSelect} />
      </Canvas>

      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {layout.uses.map((use) => (
          <span
            key={use.id}
            ref={keep(`u:${use.id}`)}
            className={[
              LABEL,
              "-translate-x-1/2 -translate-y-1/2 rounded-[13px] bg-card px-[11px] py-[3px] font-heading text-[13.5px] font-medium text-ink",
              use.lit ? "border-2 border-ink" : "border border-line",
              use.kind === "none" ? "border-dashed" : "",
            ].join(" ")}
          >
            {use.label}
          </span>
        ))}
        {layout.facts.map((fact) => (
          <button
            key={`n:${fact.id}`}
            ref={keep(`n:${fact.id}`)}
            type="button"
            aria-pressed={fact.lit}
            aria-label={`Fact ${fact.number}: ${fact.label}`}
            onClick={() => onSelect(fact.id)}
            className={`${LABEL} pointer-events-auto grid size-7 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full text-xs font-semibold text-on-ink`}
          >
            {fact.number}
          </button>
        ))}
        {layout.facts.map((fact) => (
          <span
            key={`f:${fact.id}`}
            ref={keep(`f:${fact.id}`)}
            className={`${LABEL} translate-x-6 -translate-y-1/2 text-[12.5px] ${tone(fact.lit)}`}
          >
            {fact.label}
          </span>
        ))}
        {layout.sources.map((source) => (
          <span
            key={source.id}
            ref={keep(`s:${source.id}`)}
            className={`${LABEL} translate-x-6 -translate-y-1/2 text-[12.5px] ${tone(source.lit)}`}
          >
            {source.label}
          </span>
        ))}
      </div>
    </div>
  );
}

function Scene(props: {
  layout: GraphLayout;
  anchors: Anchor[];
  labels: RefObject<Map<string, HTMLElement>>;
  onSelect: (factId: string) => void;
}): JSX.Element {
  const { layout, anchors, labels, onSelect } = props;
  const theme = useTheme();
  const palette = useMemo(() => readPalette(theme), [theme]);
  const { camera, gl, size } = useThree();
  const controls = useRef<OrbitControls | null>(null);
  const robot = useRef<THREE.Group>(null);
  const halo = useRef<THREE.Mesh>(null);
  const cubes = useRef<(THREE.Mesh | null)[]>([]);
  const pulses = useRef<(THREE.Sprite | null)[]>([]);
  const point = useMemo(() => new THREE.Vector3(), []);

  // Step back on a narrow frame (a phone) so the outer ring of sources still fits across;
  // the fog moves with the camera, so the far side fades the same way at every width.
  const distance = VIEW_DISTANCE * Math.max(1, 1.45 / (size.width / Math.max(1, size.height)));
  useEffect(() => {
    camera.position.setLength(distance);
  }, [camera, distance]);

  // Turns slowly on its own; drag to turn by hand. No zoom or pan: the memory stays framed.
  useEffect(() => {
    const orbit = new OrbitControls(camera, gl.domElement);
    Object.assign(orbit, {
      enableZoom: false,
      enablePan: false,
      enableDamping: true,
      dampingFactor: 0.08,
      autoRotate: true,
      autoRotateSpeed: 0.55,
      minPolarAngle: 0.75,
      maxPolarAngle: 1.45,
    });
    orbit.target.set(0, -0.7, 0);
    orbit.update();
    controls.current = orbit;
    return () => orbit.dispose();
  }, [camera, gl]);

  const parts = useMemo(() => {
    const guides = (
      [
        [RINGS.uses, 0.2],
        [RINGS.facts, 0],
        [RINGS.sources, 0],
      ] as const
    ).map(([radius, height]) => {
      const points = new THREE.EllipseCurve(0, 0, radius, radius)
        .getPoints(120)
        .map((p) => new THREE.Vector3(p.x, height, p.y));
      return new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints(points),
        new THREE.LineBasicMaterial({ color: palette.line }),
      );
    });
    const quiet = new THREE.LineBasicMaterial({ color: palette.grey, transparent: true, opacity: 0.38 });
    const dashed = new THREE.LineDashedMaterial({
      color: palette.grey,
      dashSize: 0.14,
      gapSize: 0.12,
      transparent: true,
      opacity: 0.55,
    });
    const inkLook = new THREE.MeshBasicMaterial({ color: palette.ink });
    const edges = layout.edges.map((edge) => {
      const from = new THREE.Vector3(...edge.from);
      const to = new THREE.Vector3(...edge.to);
      if (edge.lit) return new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(from, to), 1, 0.028, 8), inkLook);
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([from, to]), edge.dashed ? dashed : quiet);
      if (edge.dashed) line.computeLineDistances();
      return line;
    });

    // A soft white dot, tinted ink: the lights that run down the chosen path.
    const glow = document.createElement("canvas");
    glow.width = glow.height = 64;
    const paint = glow.getContext("2d");
    if (paint) {
      const fade = paint.createRadialGradient(32, 32, 0, 32, 32, 32);
      fade.addColorStop(0, "rgba(255,255,255,1)");
      fade.addColorStop(0.35, "rgba(255,255,255,.55)");
      fade.addColorStop(1, "rgba(255,255,255,0)");
      paint.fillStyle = fade;
      paint.fillRect(0, 0, 64, 64);
    }
    const route = new THREE.CurvePath<THREE.Vector3>();
    for (let i = 0; i < layout.path.length - 1; i++) {
      route.add(new THREE.LineCurve3(new THREE.Vector3(...layout.path[i]), new THREE.Vector3(...layout.path[i + 1])));
    }

    return {
      guides,
      edges,
      inkLook,
      ball: new THREE.SphereGeometry(0.3, 48, 32),
      cube: new THREE.BoxGeometry(0.34, 0.34, 0.34),
      halo: new THREE.TorusGeometry(0.42, 0.022, 12, 64),
      glow: new THREE.CanvasTexture(glow),
      route: route.curves.length > 0 ? route : null,
    };
  }, [layout, palette]);

  const balls = useMemo(
    () =>
      layout.facts.map(
        (fact) =>
          new THREE.MeshPhysicalMaterial({
            color: palette.agent(fact.agent),
            roughness: 0.35,
            clearcoat: 0.8,
            clearcoatRoughness: 0.25,
            transparent: true,
            opacity: fact.lit ? 1 : 0.75,
          }),
      ),
    [layout.facts, palette],
  );
  const blocks = useMemo(
    () =>
      layout.sources.map(
        (source) =>
          new THREE.MeshPhysicalMaterial({
            color: palette.agent(source.agent),
            roughness: 0.5,
            clearcoat: 0.4,
            transparent: true,
            opacity: source.lit ? 1 : 0.7,
          }),
      ),
    [layout.sources, palette],
  );
  const litFact = layout.facts.find((fact) => fact.lit);

  useFrame((state, delta) => {
    controls.current?.update();
    const now = state.clock.elapsedTime;
    if (robot.current) robot.current.rotation.y = Math.atan2(camera.position.x, camera.position.z) * 0.9;
    if (halo.current) halo.current.quaternion.copy(camera.quaternion);
    cubes.current.forEach((cube, index) => {
      if (cube) cube.rotation.y += delta * (0.25 + index * 0.03);
    });
    pulses.current.forEach((sprite, index) => {
      if (!sprite || !parts.route) return;
      const t = (now * 0.16 + index / 3) % 1;
      sprite.position.copy(parts.route.getPointAt(t));
      sprite.material.opacity = Math.sin(t * Math.PI);
    });

    // Lay the labels over the scene; those further back step back, the lit path stays clear.
    const middle = camera.position.length();
    for (const anchor of anchors) {
      const label = labels.current.get(anchor.key);
      if (!label) continue;
      point.set(...anchor.pos);
      const depth = point.distanceTo(camera.position) - middle;
      point.project(camera);
      label.style.transform = `translate(${((point.x + 1) / 2) * size.width}px,${((1 - point.y) / 2) * size.height}px)`;
      label.style.opacity = String(anchor.lit ? 1 : depth > 2.5 ? 0.22 : depth > 0 ? 0.5 : 0.85);
      label.style.zIndex = String(Math.round(100 - depth * 10));
    }
  });

  /** A click on a sphere chooses its fact, but not at the end of a drag. */
  const choose = (factId: string) => (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > 4) return;
    event.stopPropagation();
    onSelect(factId);
  };

  return (
    <>
      {/* The scene fades into the paper at the back, in both themes. */}
      <fog attach="fog" args={[palette.paper, distance - 1, distance + 10]} />
      <ambientLight intensity={0.8} />
      <hemisphereLight args={[palette.card, palette.wash, 0.55]} />
      <directionalLight position={[2.5, 4, 8]} intensity={1.15} />
      <directionalLight position={[-5, 2, -3]} intensity={0.8} color={palette.wash} />

      <group ref={robot} scale={0.2}>
        <KyudoRobot mood="idle" floor={false} />
      </group>

      {parts.guides.map((guide, index) => (
        <primitive key={`guide-${index}`} object={guide} />
      ))}
      {parts.edges.map((edge, index) => (
        <primitive key={layout.edges[index].key} object={edge} />
      ))}

      {layout.facts.map((fact, index) => (
        <mesh
          key={fact.id}
          geometry={parts.ball}
          material={balls[index]}
          position={fact.pos}
          onClick={choose(fact.id)}
        />
      ))}
      {layout.sources.map((source, index) => (
        <mesh
          key={source.id}
          ref={(cube) => {
            cubes.current[index] = cube;
          }}
          geometry={parts.cube}
          material={blocks[index]}
          position={source.pos}
          rotation={[0.5, index, 0.3]}
        />
      ))}
      {litFact ? <mesh ref={halo} geometry={parts.halo} material={parts.inkLook} position={litFact.pos} /> : null}

      {parts.route
        ? [0, 1, 2].map((index) => (
            <sprite
              key={`pulse-${index}`}
              ref={(sprite) => {
                pulses.current[index] = sprite;
              }}
              scale={0.45}
            >
              <spriteMaterial map={parts.glow} color={palette.ink} transparent depthWrite={false} />
            </sprite>
          ))
        : null}
    </>
  );
}
