"use client";
// Owner: M01 Shiv
/**
 * The shared memory in 3D: sources as dark spheres, the facts found there as white ones around
 * them, joined by the lines of where each fact came from. New facts fly out of their source,
 * the drawing turns slowly and can be turned by hand, and the fact being looked at lights up
 * its way to its sources in coral. Labels are pills over the drawing, like on the Pitch 2
 * slides. For the eye only: the list beside it says the same in words (KnowledgeGraphView).
 */
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import clsx from "clsx";
import { type JSX, type RefObject, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { AgentIcon } from "@/components/brand/AgentIcon";
import { type Layout3D, type PlacedNode, flight } from "@/components/graph/graph3d";

export interface GraphScene3DProps {
  layout: Layout3D;
  /** The fact being looked at (hovered or chosen): it and the way to its sources light up. */
  focusId: string | null;
  onFocus: (factId: string | null) => void;
  onSelect: (factId: string) => void;
}

type Labels = RefObject<Map<string, HTMLElement>>;

const FACT_RADIUS = 0.2;
const SOURCE_RADIUS = 0.42;
/** Facts start a little after the sources, so they fly out of something that is there. */
const FACT_DELAY = 0.25;
/** Seconds between two nodes that arrive together. */
const STAGGER = 0.07;
const LINE_WIDTH = 1.6;
/** Room between pills, and between a pill and the frame. */
const PILL_MARGIN = 6;
const FACT_LABEL_GAP = 12;
const SOURCE_LABEL_GAP = 20;

/** Token colours as real values: WebGL cannot use CSS classes. */
interface Palette {
  ink: string;
  card: string;
  coral: string;
  line: string;
  noSource: string;
}

function readPalette(): Palette {
  const css = getComputedStyle(document.documentElement);
  const token = (name: string): string => css.getPropertyValue(name).trim();
  return {
    ink: token("--ky-ink"),
    card: token("--ky-card"),
    coral: token("--ky-coral"),
    line: token("--ky-border-strong"),
    noSource: token("--ky-no-source"),
  };
}

/** A ref callback that keeps each label element findable by its node id. */
function keep(labels: Labels, id: string): (element: HTMLElement | null) => void {
  return (element) => {
    if (element) labels.current.set(id, element);
    else labels.current.delete(id);
  };
}

export function GraphScene3D({ layout, focusId, onFocus, onSelect }: GraphScene3DProps): JSX.Element {
  const labels = useRef(new Map<string, HTMLElement>());

  return (
    <div className={clsx("relative size-full", focusId !== null && "cursor-pointer")}>
      <Canvas camera={{ fov: 38, position: [0, 7.5, 12.5] }} dpr={[1, 2]} gl={{ antialias: true, alpha: true }}>
        <Scene layout={layout} focusId={focusId} onFocus={onFocus} onSelect={onSelect} labels={labels} />
      </Canvas>
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {layout.nodes.map((node) =>
          node.kind === "source" ? (
            <span
              key={node.id}
              ref={keep(labels, node.id)}
              className="absolute top-0 left-0 origin-top-left rounded-chip bg-ink px-3 py-1 text-sm font-medium whitespace-nowrap text-canvas opacity-0 shadow-card"
            >
              {node.label}
            </span>
          ) : (
            <button
              key={node.id}
              ref={keep(labels, node.id)}
              type="button"
              tabIndex={-1}
              onPointerEnter={() => onFocus(node.id)}
              onPointerLeave={() => onFocus(null)}
              onClick={() => onSelect(node.id)}
              className={clsx(
                "pointer-events-auto absolute top-0 left-0 inline-flex origin-top-left items-center gap-1.5 rounded-chip border bg-card px-3 py-1 text-sm whitespace-nowrap text-ink opacity-0 transition-[border-color,box-shadow] duration-300",
                node.id === focusId && "border-coral shadow-coral",
                node.id !== focusId && (node.sources.length ? "border-coral/30 shadow-card" : "border-no-source"),
              )}
            >
              <AgentIcon agent={node.agent ?? ""} className="size-3.5 text-coral-deep" />
              {node.label}
            </button>
          ),
        )}
      </div>
    </div>
  );
}

interface SceneProps extends GraphScene3DProps {
  labels: Labels;
}

function Scene({ layout, focusId, onFocus, onSelect, labels }: SceneProps): JSX.Element {
  const { camera, gl, size } = useThree();
  const palette = useMemo(() => readPalette(), []);
  const births = useRef(new Map<string, number>());
  const meshes = useRef(new Map<string, THREE.Mesh>());
  const controls = useRef<OrbitControls | null>(null);
  const linesChanged = useRef(true);

  const parts = useMemo(() => {
    const coral = new THREE.Color(palette.coral);
    return {
      factBall: new THREE.SphereGeometry(FACT_RADIUS, 32, 32),
      sourceBall: new THREE.SphereGeometry(SOURCE_RADIUS, 48, 48),
      fact: new THREE.MeshStandardMaterial({
        color: palette.card,
        emissive: palette.card,
        emissiveIntensity: 0.3,
        roughness: 0.35,
      }),
      source: new THREE.MeshStandardMaterial({ color: palette.ink, roughness: 0.4 }),
      orphan: new THREE.MeshStandardMaterial({ color: palette.noSource, roughness: 0.4 }),
      lit: new THREE.MeshStandardMaterial({
        color: coral,
        emissive: coral,
        emissiveIntensity: 0.25,
        roughness: 0.35,
        fog: false,
      }),
      lines: new LineSegments2(
        new LineSegmentsGeometry(),
        new LineMaterial({ linewidth: LINE_WIDTH, vertexColors: true, transparent: true, opacity: 0.9 }),
      ),
      coral,
      line: new THREE.Color(palette.line),
      faint: new THREE.Color(palette.line).lerp(new THREE.Color(palette.card), 0.65),
    };
  }, [palette]);

  // Everything made by hand above is freed with the scene.
  useEffect(
    () => () => {
      for (const part of [parts.factBall, parts.sourceBall, parts.fact, parts.source, parts.orphan, parts.lit]) {
        part.dispose();
      }
      parts.lines.geometry.dispose();
      parts.lines.material.dispose();
    },
    [parts],
  );

  // Facts on screen and the fact in focus: the lines need new places or colours.
  const lit = useMemo(() => {
    if (focusId === null) return null;
    const fact = layout.nodes.find((node) => node.id === focusId);
    return new Set([focusId, ...(fact?.sources ?? [])]);
  }, [layout, focusId]);
  useEffect(() => {
    linesChanged.current = true;
  }, [layout, lit]);

  // Turn slowly on its own, by hand on drag; stand still while someone looks at a fact.
  useEffect(() => {
    const orbit = new OrbitControls(camera, gl.domElement);
    Object.assign(orbit, {
      enableZoom: false,
      enablePan: false,
      enableDamping: true,
      dampingFactor: 0.08,
      autoRotate: true,
      autoRotateSpeed: 0.55,
      minPolarAngle: Math.PI * 0.28,
      maxPolarAngle: Math.PI * 0.62,
    });
    controls.current = orbit;
    return () => orbit.dispose();
  }, [camera, gl]);
  useEffect(() => {
    if (controls.current) controls.current.autoRotate = focusId === null;
  }, [focusId]);

  // Step back far enough to see all of it, also when the graph has grown.
  const reach = Math.max(1, layout.radius);
  useEffect(() => {
    camera.position.setLength(Math.max(12, reach * 2.2 + 2));
  }, [camera, reach]);

  useEffect(() => {
    parts.lines.material.resolution.set(size.width, size.height);
  }, [parts, size]);

  // Changed every frame, so refs: where each node is now and how far it has arrived (0 to 1).
  const places = useRef(new Map<string, THREE.Vector3>());
  const arrived = useRef(new Map<string, number>());
  const screen = useRef(new THREE.Vector3());
  const shownOpacity = useRef(new Map<string, number>());

  function materialFor(node: PlacedNode): THREE.Material {
    if (lit?.has(node.id)) return parts.lit;
    if (node.kind === "source") return parts.source;
    return node.sources.length ? parts.fact : parts.orphan;
  }

  function drawLines(): void {
    const positions: number[] = [];
    const colors: number[] = [];
    for (const edge of layout.edges) {
      const from = places.current.get(edge.from);
      const to = places.current.get(edge.to);
      if (!from || !to) continue;
      positions.push(from.x, from.y, from.z, to.x, to.y, to.z);
      const tint = edge.from === focusId ? parts.coral : lit ? parts.faint : parts.line;
      colors.push(tint.r, tint.g, tint.b, tint.r, tint.g, tint.b);
    }
    if (positions.length === 0) return;
    parts.lines.geometry.setPositions(positions);
    parts.lines.geometry.setColors(colors);
  }

  /**
   * Pills over the drawing, nearest first: a pill that would cover one in front of it fades
   * out (the ball stays), so every label that shows can be read. Sources and the fact in focus
   * always show. Pills stay inside the frame.
   */
  function placeLabels(): void {
    const near = camera.position.length() - reach;
    const placed = layout.nodes.flatMap((node) => {
      const label = labels.current.get(node.id);
      const at = places.current.get(node.id);
      if (!label || !at) return [];
      const point = screen.current.copy(at).project(camera);
      const depth = Math.min(1, Math.max(0, (camera.position.distanceTo(at) - near) / (2 * reach)));
      const scale = 1 - 0.2 * depth;
      const width = label.offsetWidth * scale;
      const height = label.offsetHeight * scale;
      const half = width / 2 + PILL_MARGIN;
      const x = Math.min(size.width - half, Math.max(half, ((point.x + 1) / 2) * size.width));
      const y = ((1 - point.y) / 2) * size.height;
      const top = node.kind === "source" ? y + SOURCE_LABEL_GAP : y - FACT_LABEL_GAP - height;
      const always = node.kind === "source" || node.id === focusId;
      return [{ node, label, x, top, width, height, depth, scale, always }];
    });
    placed.sort((a, b) => Number(b.always) - Number(a.always) || a.depth - b.depth);

    const shown: { left: number; top: number; right: number; bottom: number }[] = [];
    for (const pill of placed) {
      const box = {
        left: pill.x - pill.width / 2,
        top: pill.top,
        right: pill.x + pill.width / 2,
        bottom: pill.top + pill.height,
      };
      const covered = shown.some(
        (other) =>
          box.left < other.right + PILL_MARGIN &&
          box.right > other.left - PILL_MARGIN &&
          box.top < other.bottom + PILL_MARGIN &&
          box.bottom > other.top - PILL_MARGIN,
      );
      const visible = pill.always || !covered;
      if (visible) shown.push(box);

      const dim = lit && !lit.has(pill.node.id) ? 0.3 : 1;
      const fade = pill.node.id === focusId ? 1 : (1 - 0.55 * pill.depth) * dim;
      const goal = visible ? (arrived.current.get(pill.node.id) ?? 0) * fade : 0;
      const now = shownOpacity.current.get(pill.node.id) ?? 0;
      const opacity = now + (goal - now) * 0.2;
      shownOpacity.current.set(pill.node.id, opacity);
      pill.label.style.opacity = String(opacity);
      pill.label.style.pointerEvents = visible ? "" : "none";
      pill.label.style.zIndex = String(Math.round((1 - pill.depth) * 100));
      pill.label.style.transform = `translate3d(${pill.x - pill.width / 2}px, ${pill.top}px, 0) scale(${pill.scale})`;
    }
  }

  useFrame(({ clock }) => {
    const now = clock.elapsedTime;
    controls.current?.update();
    let fresh = 0;
    let flying = false;
    for (const node of layout.nodes) {
      if (!births.current.has(node.id)) {
        births.current.set(node.id, now + fresh * STAGGER + (node.kind === "fact" ? FACT_DELAY : 0));
        fresh += 1;
      }
      const progress = flight(now - (births.current.get(node.id) ?? now));
      if (progress < 1) flying = true;
      arrived.current.set(node.id, progress);
      const at = places.current.get(node.id) ?? new THREE.Vector3();
      at.set(
        node.origin.x + (node.position.x - node.origin.x) * progress,
        node.origin.y + (node.position.y - node.origin.y) * progress,
        node.origin.z + (node.position.z - node.origin.z) * progress,
      );
      places.current.set(node.id, at);
      const mesh = meshes.current.get(node.id);
      if (mesh) {
        mesh.position.copy(at);
        mesh.scale.setScalar(Math.max(0.001, progress));
        mesh.material = materialFor(node);
      }
    }
    if (flying || linesChanged.current) {
      drawLines();
      linesChanged.current = false;
    }
    placeLabels();
  });

  return (
    <>
      <fog attach="fog" args={[palette.card, 8, Math.max(12, reach * 2.2 + 2) + reach + 6]} />
      <ambientLight intensity={1.1} />
      <hemisphereLight args={[palette.card, palette.coral, 0.35]} />
      <directionalLight position={[4, 10, 7]} intensity={1.6} />

      <group visible={layout.edges.length > 0}>
        <primitive object={parts.lines} />
      </group>

      {layout.nodes.map((node) => (
        <mesh
          key={node.id}
          ref={(mesh: THREE.Mesh | null) => {
            if (mesh) meshes.current.set(node.id, mesh);
            else meshes.current.delete(node.id);
          }}
          geometry={node.kind === "source" ? parts.sourceBall : parts.factBall}
          material={materialFor(node)}
          scale={0.001}
          onPointerOver={(event) => {
            if (node.kind !== "fact") return;
            event.stopPropagation();
            onFocus(node.id);
          }}
          onPointerOut={() => {
            if (node.kind === "fact") onFocus(null);
          }}
          onClick={(event) => {
            if (node.kind !== "fact") return;
            event.stopPropagation();
            onSelect(node.id);
          }}
        />
      ))}
    </>
  );
}
