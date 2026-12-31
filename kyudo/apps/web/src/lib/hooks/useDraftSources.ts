"use client";

// Owner: M01 Shiv
/**
 * The sources behind every part of one draft (each agenda line, e-mail and GitLab issue), loaded
 * together so the draft page can number its footnotes and fill its margin. A part whose sources
 * cannot be read simply has none; the others still show.
 */
import { useEffect, useState } from "react";
import { getProvenance } from "@/lib/api";
import type { Draft, Provenance } from "@/lib/contracts";

const EMPTY: ReadonlyMap<string, Provenance[]> = new Map();

/** Item id → its sources; empty until loaded. */
export function useDraftSources(runId: string, draft: Draft): ReadonlyMap<string, Provenance[]> {
  const [loaded, setLoaded] = useState<{ key: string; sources: ReadonlyMap<string, Provenance[]> } | null>(null);
  const ids = [...draft.agenda, ...draft.emails, ...draft.issues].map((item) => item.id);
  const key = `${runId}/${ids.join(",")}`;

  useEffect(() => {
    let live = true;
    const itemIds = key
      .slice(key.indexOf("/") + 1)
      .split(",")
      .filter(Boolean);
    Promise.allSettled(itemIds.map((itemId) => getProvenance(runId, itemId))).then((results) => {
      if (!live) return;
      const sources = new Map<string, Provenance[]>();
      results.forEach((result, index) => {
        sources.set(itemIds[index], result.status === "fulfilled" ? result.value : []);
      });
      setLoaded({ key, sources });
    });
    return () => {
      live = false;
    };
  }, [runId, key]);

  return loaded?.key === key ? loaded.sources : EMPTY;
}
