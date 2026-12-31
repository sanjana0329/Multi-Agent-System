"use client";

// Owner: M01 Shiv
/** The theme the page shows right now; re-renders when someone switches it (drawings recolour with it). */
import { useSyncExternalStore } from "react";
import { type Theme, currentTheme } from "@/lib/theme";

/** Follows the class on <html>, so every part of the page agrees. */
function subscribe(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
}

const serverTheme = (): Theme => "light";

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, currentTheme, serverTheme);
}
