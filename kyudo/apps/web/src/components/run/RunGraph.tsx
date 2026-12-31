"use client";
// Owner: M01 Shiv
/**
 * Shared memory in the run view: every fact the agents stored, joined to its source, growing
 * while the run works. Choosing a fact opens Why? with the original it came from.
 */
import { type JSX, useCallback, useId, useRef, useState } from "react";
import { KnowledgeGraphView } from "@/components/graph/KnowledgeGraphView";
import { ErrorState, LoadingState } from "@/components/ui/states";
import { WhyPanel } from "@/components/why/WhyPanel";
import { ProgressIcon } from "@/components/run/ProgressIcon";
import { ApiError, getFactProvenance } from "@/lib/api";
import type { Provenance } from "@/lib/contracts";
import type { RunGraphState } from "@/lib/hooks/useRunGraph";

export interface RunGraphProps {
  runId: string;
  state: RunGraphState;
  /** True while the run works: the graph still grows. */
  live: boolean;
}

const NO_SOURCE = "The source of this fact could not be loaded. Please try again.";

export function RunGraph({ runId, state, live }: RunGraphProps): JSX.Element {
  const headingId = useId();
  const [why, setWhy] = useState<{ title: string; provenance: Provenance[] } | null>(null);
  const [whyError, setWhyError] = useState<string | null>(null);
  const latest = useRef(0);
  const closeWhy = useCallback(() => setWhy(null), []);
  const { elements } = state;

  const openWhy = useCallback(
    (factId: string) => {
      const asked = ++latest.current;
      const title = elements?.nodes.find((node) => node.id === factId)?.label ?? factId;
      setWhyError(null);
      getFactProvenance(runId, factId)
        .then((proof) => {
          if (asked === latest.current) setWhy({ title, provenance: [proof] });
        })
        .catch((error: unknown) => {
          if (asked === latest.current) setWhyError(error instanceof ApiError ? error.message : NO_SOURCE);
        });
    },
    [runId, elements],
  );

  return (
    <section aria-labelledby={headingId}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id={headingId} className="text-xl font-semibold text-ink">
          Shared memory
        </h2>
        {live && elements ? (
          <p className="inline-flex items-center gap-2 text-base text-muted">
            <ProgressIcon state="active" className="size-4" />
            Growing while the agents work
          </p>
        ) : null}
      </div>
      <p className="mt-1 max-w-2xl text-base text-muted">
        Every fact an agent finds is stored with its source. Choose one to see where it came from.
      </p>

      <div className="mt-4">
        {state.status === "loading" ? <LoadingState label="Loading the knowledge graph" rows={3} /> : null}
        {state.status === "error" && elements === null ? (
          <ErrorState message={state.error ?? "The knowledge graph could not be loaded right now."} />
        ) : null}
        {elements ? <KnowledgeGraphView elements={elements} onSelect={openWhy} /> : null}
      </div>

      {state.status === "error" && elements ? <p className="mt-3 text-base text-muted">{state.error}</p> : null}
      {whyError ? (
        <p role="alert" className="mt-3 text-base text-ink">
          {whyError}
        </p>
      ) : null}

      <WhyPanel open={why !== null} title={why?.title ?? ""} provenance={why?.provenance ?? []} onClose={closeWhy} />
    </section>
  );
}
