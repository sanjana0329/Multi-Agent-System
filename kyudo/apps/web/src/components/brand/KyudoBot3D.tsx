"use client";
// Owner: M01 Shiv
/**
 * The Kyudo robot in 3D, built from the logo's own outline (KYUDO_LOGO): a glossy coral body
 * with depth, a white domed face and two coral eyes. It bobs gently, blinks now and then and
 * looks at whatever you point at or type in. While a run starts it thinks: it looks around and
 * coral rings ripple out under it, like around the robot on the Pitch 2 slides. Decoration only.
 * KyudoRobot is the figure alone, for other scenes (the run's live stage): there the scene says
 * where it looks instead of the pointer.
 */
import { Canvas, useFrame } from "@react-three/fiber";
import { type JSX, type RefObject, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { SVGLoader } from "three/addons/loaders/SVGLoader.js";
import { type Gaze, type ScreenPoint, blinkAmount, gazeToward, thinkingGaze } from "@/components/brand/bot3d";
import { KYUDO_LOGO } from "@/components/brand/KyudoBot";
import { useTheme } from "@/lib/hooks/useTheme";
import type { Theme } from "@/lib/theme";

export interface KyudoBot3DProps {
  /** idle: looks at you and what you do · thinking: a run is starting. */
  mood: "idle" | "thinking";
}

export interface KyudoRobotProps extends KyudoBot3DProps {
  /** The element the robot is drawn in: it looks at the pointer from there. */
  frame?: RefObject<HTMLElement | null>;
  /** Where to look instead of the pointer (-1 to 1 each way); null looks straight ahead. */
  look?: RefObject<Gaze | null>;
  /** The soft shadow and the coral rings under its feet. */
  floor?: boolean;
}

/** Logo units to scene units: the logo is about 460 × 560 units, the robot 4.6 × 5.6. */
const UNIT = 1 / 100;
/** The logo's middle becomes the scene's middle. */
const MIDDLE = { x: 230, y: 280 };
const BODY_DEPTH = 70;
const BEVEL = 22;
/** Front of the body, where the face sits. */
const FRONT = (BODY_DEPTH / 2 + BEVEL) * UNIT;
/** How far the face dome bulges out, in logo units. */
const DOME = 38;
/** Eye pair: half the distance between the eyes, and how far they may wander inside the face. */
const EYE_SPREAD = 45.5;
const EYE_LIFT = -12;
const EYE_TRAVEL = { x: 42, y: 34 };
/** How far the whole robot turns towards what it looks at, in radians. */
const TURN = { yaw: 0.3, pitch: 0.15 };
const GROUND = -2.95;
const RINGS = [1.55, 2.05, 2.55];

interface Palette {
  coral: string;
  coralTint: string;
  card: string;
  ink: string;
  face: string;
}

/** The colours of the tokens for this theme (the theme is passed so the palette is read again when it changes). */
function readPalette(_theme: Theme): Palette {
  const css = getComputedStyle(document.documentElement);
  const token = (name: string): string => css.getPropertyValue(name).trim();
  return {
    coral: token("--ky-coral"),
    coralTint: token("--ky-coral-tint"),
    card: token("--ky-card"),
    ink: token("--ky-ink"),
    face: token("--ky-logo-face"),
  };
}

/** A point of the logo (its units, y down) in the scene (y up). */
function fromLogo(x: number, y: number): THREE.Vector2 {
  return new THREE.Vector2((x - MIDDLE.x) * UNIT, -(y - MIDDLE.y) * UNIT);
}

/** The logo's body outline pushed out into a rounded slab. */
function bodyGeometry(): THREE.ExtrudeGeometry {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg"><path d="${KYUDO_LOGO.body}"/></svg>`;
  const shapes = new SVGLoader().parse(svg).paths.flatMap((path) => SVGLoader.createShapes(path));
  const geometry = new THREE.ExtrudeGeometry(shapes, {
    depth: BODY_DEPTH,
    bevelEnabled: true,
    bevelThickness: BEVEL,
    bevelSize: 12,
    bevelSegments: 10,
    curveSegments: 24,
  });
  geometry.translate(-MIDDLE.x, -MIDDLE.y, -BODY_DEPTH / 2);
  // SVG y grows downwards: half a turn round the x axis flips y (and z) and keeps the faces outward.
  geometry.rotateX(Math.PI);
  geometry.scale(UNIT, UNIT, UNIT);
  return geometry;
}

/** A soft round shadow under the robot, painted once. */
function shadowTexture(ink: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const paint = canvas.getContext("2d");
  if (paint) {
    const { r, g, b } = new THREE.Color(ink);
    const shade = (alpha: number): string => `rgba(${r * 255}, ${g * 255}, ${b * 255}, ${alpha})`;
    const fill = paint.createRadialGradient(64, 64, 0, 64, 64, 64);
    fill.addColorStop(0, shade(0.32));
    fill.addColorStop(1, shade(0));
    paint.fillStyle = fill;
    paint.fillRect(0, 0, 128, 128);
  }
  return new THREE.CanvasTexture(canvas);
}

export function KyudoBot3D({ mood }: KyudoBot3DProps): JSX.Element {
  const frame = useRef<HTMLDivElement>(null);
  return (
    <div ref={frame} aria-hidden="true" className="pointer-events-none size-full">
      <Canvas
        flat
        dpr={[1, 2]}
        camera={{ fov: 32, position: [0, 1.2, 14.2] }}
        gl={{ antialias: true, alpha: true }}
        onCreated={({ camera }) => camera.lookAt(0, -0.45, 0)}
      >
        <KyudoRobot mood={mood} frame={frame} />
      </Canvas>
    </div>
  );
}

export function KyudoRobot({ mood, frame, look, floor = true }: KyudoRobotProps): JSX.Element {
  // The robot keeps the logo's coral and white face; the light around it follows the theme.
  const theme = useTheme();
  const palette = useMemo(() => readPalette(theme), [theme]);
  const robot = useRef<THREE.Group>(null);
  const eyes = useRef<THREE.Group>(null);
  const shadow = useRef<THREE.Mesh>(null);
  const rings = useRef<(THREE.Mesh | null)[]>([]);
  const target = useRef<ScreenPoint | null>(null);
  const gaze = useRef<Gaze>({ x: 0, y: 0 });

  const parts = useMemo(() => {
    const face = KYUDO_LOGO.face;
    return {
      body: bodyGeometry(),
      dome: new THREE.SphereGeometry(1, 64, 48),
      eye: new THREE.SphereGeometry(1, 32, 24),
      ring: new THREE.RingGeometry(0.985, 1, 128),
      floor: new THREE.PlaneGeometry(1, 1),
      coral: new THREE.MeshPhysicalMaterial({
        color: palette.coral,
        emissive: palette.coral,
        emissiveIntensity: 0.22,
        roughness: 0.42,
        clearcoat: 0.6,
        clearcoatRoughness: 0.3,
      }),
      visor: new THREE.MeshPhysicalMaterial({
        color: palette.face,
        emissive: palette.face,
        emissiveIntensity: 0.35,
        roughness: 0.22,
        clearcoat: 1,
      }),
      eyeShine: new THREE.MeshStandardMaterial({ color: palette.coral, roughness: 0.3 }),
      ripples: RINGS.map(
        () => new THREE.MeshBasicMaterial({ color: palette.coral, transparent: true, depthWrite: false }),
      ),
      shade: new THREE.MeshBasicMaterial({ map: shadowTexture(palette.ink), transparent: true, depthWrite: false }),
      faceAt: fromLogo(face.cx, face.cy),
      faceSize: new THREE.Vector3(face.rx * UNIT, face.ry * UNIT, DOME * UNIT),
    };
  }, [palette]);

  useEffect(
    () => () => {
      for (const geometry of [parts.body, parts.dome, parts.eye, parts.ring, parts.floor]) geometry.dispose();
      parts.shade.map?.dispose();
      for (const material of [parts.coral, parts.visor, parts.eyeShine, parts.shade, ...parts.ripples])
        material.dispose();
    },
    [parts],
  );

  // Look at the pointer, or at the field that just got the keyboard; straight ahead when it leaves.
  // In a scene that says where to look, the pointer does not count.
  useEffect(() => {
    if (look) return;
    const point = (event: PointerEvent): void => {
      target.current = { x: event.clientX, y: event.clientY };
    };
    const focus = (event: FocusEvent): void => {
      if (!(event.target instanceof HTMLElement)) return;
      const box = event.target.getBoundingClientRect();
      target.current = { x: box.left + Math.min(box.width / 2, 160), y: box.top + box.height / 2 };
    };
    const away = (): void => {
      target.current = null;
    };
    window.addEventListener("pointermove", point);
    window.addEventListener("focusin", focus);
    document.documentElement.addEventListener("pointerleave", away);
    return () => {
      window.removeEventListener("pointermove", point);
      window.removeEventListener("focusin", focus);
      document.documentElement.removeEventListener("pointerleave", away);
    };
  }, [look]);

  useFrame(({ clock }, delta) => {
    const now = clock.elapsedTime;
    const thinking = mood === "thinking";
    const box = frame?.current?.getBoundingClientRect();
    const middle = box ? { x: box.left + box.width / 2, y: box.top + box.height * 0.45 } : null;
    const wanted = thinking
      ? thinkingGaze(now)
      : look
        ? (look.current ?? { x: 0, y: 0 })
        : !middle || !target.current
          ? { x: 0, y: 0 }
          : gazeToward(target.current, middle, Math.max(700, window.innerWidth * 0.6));
    const ease = 1 - Math.exp(-delta * (thinking ? 5 : 7));
    gaze.current = {
      x: gaze.current.x + (wanted.x - gaze.current.x) * ease,
      y: gaze.current.y + (wanted.y - gaze.current.y) * ease,
    };

    const bob = thinking ? Math.sin(now * 3.2) * 0.1 : Math.sin(now * 1.5) * 0.06;
    if (robot.current) {
      robot.current.position.y = bob;
      robot.current.rotation.y = gaze.current.x * TURN.yaw;
      robot.current.rotation.x = gaze.current.y * TURN.pitch;
      robot.current.rotation.z = thinking ? Math.sin(now * 1.3) * 0.05 : 0;
    }

    if (eyes.current) {
      const { rx, ry } = KYUDO_LOGO.face;
      const dx = gaze.current.x * EYE_TRAVEL.x;
      const dy = EYE_LIFT + gaze.current.y * EYE_TRAVEL.y;
      const onDome = Math.sqrt(Math.max(0, 1 - (dx / rx) ** 2 - (dy / ry) ** 2));
      eyes.current.position.set(
        parts.faceAt.x + dx * UNIT,
        parts.faceAt.y - dy * UNIT,
        FRONT - 0.05 + parts.faceSize.z * onDome,
      );
      eyes.current.scale.set(1, blinkAmount(now), 1);
    }

    if (shadow.current) shadow.current.scale.setScalar(3.4 - bob * 2);

    rings.current.forEach((ring, index) => {
      if (!ring) return;
      const material = ring.material as THREE.MeshBasicMaterial;
      if (thinking) {
        const phase = (now * 0.55 + index / RINGS.length) % 1;
        ring.scale.setScalar(RINGS[0] * (1 + phase * 0.9));
        material.opacity = (1 - phase) * 0.4;
      } else {
        ring.scale.setScalar(RINGS[index] * (1 + Math.sin(now * 0.8 + index) * 0.015));
        material.opacity = 0.24 - index * 0.07;
      }
    });
  });

  const { rx } = KYUDO_LOGO.face;
  const eyeRadius = KYUDO_LOGO.eyes[0].r * UNIT;
  return (
    <>
      <ambientLight intensity={0.8} />
      <hemisphereLight args={[palette.card, palette.coralTint, 0.55]} />
      <directionalLight position={[2.5, 4, 8]} intensity={1.15} />
      <directionalLight position={[-5, 2, -3]} intensity={0.8} color={palette.coralTint} />

      <group position-y={GROUND} rotation-x={-Math.PI / 2} visible={floor}>
        <mesh ref={shadow} geometry={parts.floor} material={parts.shade} position-z={0.001} />
        {RINGS.map((radius, index) => (
          <mesh
            key={radius}
            ref={(mesh: THREE.Mesh | null) => {
              rings.current[index] = mesh;
            }}
            geometry={parts.ring}
            material={parts.ripples[index]}
            scale={radius}
          />
        ))}
      </group>

      <group ref={robot}>
        <mesh geometry={parts.body} material={parts.coral} />
        <mesh
          geometry={parts.dome}
          material={parts.visor}
          position={[parts.faceAt.x, parts.faceAt.y, FRONT - 0.05]}
          scale={parts.faceSize}
        />
        <group ref={eyes}>
          {[-1, 1].map((side) => (
            <mesh
              key={side}
              geometry={parts.eye}
              material={parts.eyeShine}
              position-x={side * EYE_SPREAD * UNIT}
              scale={[eyeRadius, eyeRadius, Math.min(eyeRadius, (rx * UNIT) / 12)]}
            />
          ))}
        </group>
      </group>
    </>
  );
}
