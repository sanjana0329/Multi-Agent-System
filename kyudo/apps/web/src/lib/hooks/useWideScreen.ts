// Owner: M01 Shiv
/**
 * Whether the window is wide enough for the large drawings (the robot beside the goal box, the
 * run's 3D stage): Tailwind's lg, 1024 px. Follows the window as it is resized; false on the server.
 */
import { useSyncExternalStore } from "react";

const WIDE_SCREEN = "(min-width: 1024px)";

function watchWidth(changed: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => undefined;
  const query = window.matchMedia(WIDE_SCREEN);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
}

function isWide(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia(WIDE_SCREEN).matches;
}

/** True from 1024 px wide on. */
export function useWideScreen(): boolean {
  return useSyncExternalStore(watchWidth, isWide, () => false);
}
