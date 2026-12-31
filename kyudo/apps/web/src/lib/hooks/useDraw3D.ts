// Owner: M01 Shiv
/**
 * Whether this browser should draw something in 3D (the shared memory graph, the Kyudo robot):
 * only with WebGL and without a wish for less motion. Everyone else gets the flat version.
 */
import { useSyncExternalStore } from "react";

/** 3D only with WebGL and without a wish for less motion; everyone else gets the flat drawing. */
export function canDraw3D(browser: Window | undefined): boolean {
  if (!browser || !("WebGLRenderingContext" in browser)) return false;
  if (browser.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  try {
    const canvas = browser.document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

/** The answer of canDraw3D, asked once; asked again when the motion setting changes. */
let drawIn3D: boolean | null = null;

function watchMotionSetting(changed: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => undefined;
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  const onChange = (): void => {
    drawIn3D = null;
    changed();
  };
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** True when this browser should draw in 3D; false on the server. */
export function useDraw3D(): boolean {
  return useSyncExternalStore(
    watchMotionSetting,
    () => (drawIn3D ??= canDraw3D(window)),
    () => false,
  );
}
