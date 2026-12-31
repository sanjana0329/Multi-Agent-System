"use client";

// Owner: M01 Shiv
/**
 * /memory/[id]: what the agents of one run found. As a map it reads like an answer to "where did
 * this come from?" (sources, facts, where each fact was used); as a graph it is the same memory
 * in 3D (flat where the browser cannot, or with less motion). Choosing a fact lights its path and
 * the panel beside it says what was saved, who found it, when, and how sure Kyudo is. The replay
 * shows the memory growing in the order the agents found the facts.
 */
import Link from "next/link";
import { useParams } from "next/navigation";
import { type JSX, type ReactNode, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { agentHue } from "@/components/brand/agentHue";
import { FactDetail } from "@/components/memory/FactDetail";
import { MemoryGraph } from "@/components/memory/MemoryGraph";
import { MemoryMap } from "@/components/memory/MemoryMap";
import { MemoryReplay } from "@/components/memory/MemoryReplay";
import { graphLayout } from "@/components/memory/graphLayout";
import { defaultFact, memoryModel, onlyAgent, replayWindow, visibleAt } from "@/components/memory/memoryModel";
import { agendaTitle } from "@/components/run/RunNotebook";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { ApiError, getDraft, getFactProvenance, getRun } from "@/lib/api";
import type { AgentName, Draft, Provenance, RunDetail } from "@/lib/contracts";
import { agentLabel, formatDay } from "@/lib/format";
import { useRunGraph } from "@/lib/hooks/useRunGraph";

type Loaded = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; detail: RunDetail };
type View = "map" | "graph";

const TITLE = "ky-display text-[2.125rem] text-ink";

export default function MemoryPage(): JSX.Element {
  return (
    <main className="flex w-full flex-1 flex-col">
      <Suspense fallback={<MemoryLoading />}>
        <MemoryPageContent />
      </Suspense>
    </main>
  );
}

function MemoryLoading(): JSX.Element {
  return (
    <div className="px-5 pt-5 sm:px-10">
      <h1 className={TITLE}>Shared memory</h1>
      <div className="mt-10 max-w-3xl">
        <LoadingState label="Loading the shared memory" rows={3} />
      </div>
    </div>
  );
}

function MemoryPageContent(): JSX.Element {
  const { id } = useParams<{ id: string }>();
  const [loaded, setLoaded] = useState<Loaded>({ kind: "loading" });

  const load = useCallback(() => {
    getRun(id)
      .then((detail) => setLoaded({ kind: "ready", detail }))
      .catch((error: unknown) =>
        setLoaded({
          kind: "error",
          message: error instanceof ApiError ? error.message : "This run could not be loaded. Please try again.",
        }),
      );
  }, [id]);
  useEffect(load, [load]);

  if (loaded.kind === "loading") return <MemoryLoading />;
  if (loaded.kind === "error") {
    return (
      <div className="px-5 pt-5 sm:px-10">
        <h1 className={TITLE}>Shared memory</h1>
        <div className="mt-10 max-w-2xl space-y-4">
          <ErrorState
            message={loaded.message}
            onRetry={() => {
              setLoaded({ kind: "loading" });
              load();
            }}
          />
          <Link href="/runs" className="link-draw inline-flex min-h-11 items-center text-base text-ink">
            Back to all runs
          </Link>
        </div>
      </div>
    );
  }
  return <MemoryView runId={id} detail={loaded.detail} />;
}

function MemoryView({ runId, detail }: { runId: string; detail: RunDetail }): JSX.Element {
  const { run, plan } = detail;
  const working = run.status === "queued" || run.status === "running";
  const graph = useRunGraph(runId, working);
  const draft = useDraft(runId, run.status);
  const [view, setView] = useState<View>("map");
  const [agent, setAgent] = useState<AgentName | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [moment, setMoment] = useState<string | null>(null);

  const full = useMemo(
    () => memoryModel(graph.elements ?? { nodes: [], edges: [] }, draft, agendaTitle(plan)),
    [graph.elements, draft, plan],
  );
  const provenance = useProvenance(
    runId,
    full.facts.map((f) => f.id),
  );
  const model = onlyAgent(full, agent);
  const selected = model.facts.some((f) => f.id === chosen) ? chosen : defaultFact(model);
  const visible = visibleAt(model.facts, provenance, moment);
  const span = replayWindow(full.facts, provenance);
  const agents = [...new Set(full.facts.flatMap((f) => (f.agent ? [f.agent] : [])))];
  const fact = model.facts.find((f) => f.id === selected) ?? null;

  // The graph shows the same facts as the map: one agent's, and only those found by the replay's moment.
  const shownKey = model.facts
    .filter((f) => visible.has(f.id))
    .map((f) => f.id)
    .join(",");
  const layout = useMemo(() => {
    const shown = new Set(shownKey.split(","));
    const facts = model.facts.filter((f) => shown.has(f.id));
    return graphLayout(
      {
        facts,
        sources: model.sources.filter((source) => facts.some((f) => f.sourceId === source.id)),
        uses: model.uses,
      },
      selected,
    );
    // model is rebuilt each render; the key, the agent, the draft and the selection say when it changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownKey, agent, full, selected]);

  return (
    // The view fills the screen under the top bar; the header and replay keep their own height.
    <div className="flex flex-col lg:h-[calc(100dvh-4rem)]">
      <header className="flex shrink-0 flex-col gap-5 border-b border-line px-5 pt-5 pb-5 sm:px-10 lg:flex-row lg:gap-6">
        <div className="min-w-0">
          <p className="text-sm text-muted">
            From the run{" "}
            <Link href={`/run/${runId}`} className="link-draw text-ink">
              “{run.goal}”
            </Link>
            , {formatDay(run.created_at.slice(0, 10))}
          </p>
          <h1 className={`${TITLE} mt-1`}>Shared memory</h1>
          <p className="ky-aside mt-1.5 text-[1.0625rem] leading-[1.4] text-muted">
            What the agents found. Every fact keeps its source; agents read from here.
          </p>
        </div>
        <div className="flex flex-col gap-3.5 lg:ml-auto lg:items-end lg:pt-1.5">
          <div
            role="group"
            aria-label="View"
            className="flex self-start overflow-hidden rounded-[9px] border border-line text-sm lg:self-end"
          >
            {(["map", "graph"] as const).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={view === option}
                onClick={() => setView(option)}
                className={[
                  "min-h-9 px-4 transition-colors",
                  view === option ? "bg-ink text-on-ink" : "text-muted hover:text-ink",
                ].join(" ")}
              >
                {option === "map" ? "Map" : "Graph"}
              </button>
            ))}
          </div>
          <div role="group" aria-label="Show the facts of" className="flex flex-wrap gap-2 lg:justify-end">
            <Chip on={agent === null} onClick={() => setAgent(null)}>
              All agents
            </Chip>
            {agents.map((name) => (
              <Chip key={name} on={agent === name} onClick={() => setAgent(agent === name ? null : name)}>
                <span aria-hidden="true" className={`size-2 rounded-full ${agentHue(name).solid}`} />
                {agentLabel(name)}
              </Chip>
            ))}
          </div>
        </div>
      </header>

      {graph.status === "loading" && !graph.elements ? (
        <div className="max-w-3xl px-5 pt-8 sm:px-10">
          <LoadingState label="Loading the facts" rows={3} />
        </div>
      ) : graph.status === "error" && !graph.elements ? (
        <div className="max-w-2xl px-5 pt-8 sm:px-10">
          <ErrorState message={graph.error ?? "The shared memory could not be loaded. Please try again."} />
        </div>
      ) : full.facts.length === 0 ? (
        <div className="max-w-2xl px-5 pt-8 sm:px-10">
          <EmptyState title="No facts yet" action={{ href: `/run/${runId}`, label: "Watch the run" }}>
            The agents put every fact here with its source as soon as they find it.
          </EmptyState>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_23.125rem]">
            <div className="min-w-0 lg:overflow-y-auto">
              {view === "map" ? (
                <MemoryMap
                  model={model}
                  selected={selected}
                  visible={visible}
                  provenance={provenance}
                  onSelect={setChosen}
                />
              ) : (
                <MemoryGraph layout={layout} onSelect={setChosen} />
              )}
            </div>
            <aside
              aria-label="Selected fact"
              className="border-t border-line px-5 py-[1.375rem] sm:px-7 lg:overflow-y-auto lg:border-t-0 lg:border-l"
            >
              <FactDetail model={full} fact={fact} provenance={selected ? provenance[selected] : undefined} />
            </aside>
          </div>
          {span ? (
            <MemoryReplay
              window={span}
              marks={[...new Set(full.facts.flatMap((f) => (provenance[f.id] ? [provenance[f.id].retrieved_at] : [])))]}
              moment={moment}
              onMoment={setMoment}
            />
          ) : null}
        </>
      )}
    </div>
  );
}

function Chip(props: { on: boolean; onClick: () => void; children: ReactNode }): JSX.Element {
  return (
    <button
      type="button"
      aria-pressed={props.on}
      onClick={props.onClick}
      className={[
        "press inline-flex min-h-8 items-center gap-1.5 rounded-chip border bg-card px-[11px] text-[13px] transition-colors",
        props.on ? "border-ink font-medium text-ink" : "border-line text-graphite hover:border-line-strong",
      ].join(" ")}
    >
      {props.children}
    </button>
  );
}

/** The draft, once the run has one: it says where each fact was used. Before that: null. */
function useDraft(runId: string, status: RunDetail["run"]["status"]): Draft | null {
  const [draft, setDraft] = useState<Draft | null>(null);
  const hasDraft = status === "awaiting_approval" || status === "done";
  useEffect(() => {
    if (!hasDraft) return;
    let active = true;
    getDraft(runId)
      .then((found) => {
        if (active) setDraft(found);
      })
      .catch(() => undefined); // without the draft the map still shows sources and facts
    return () => {
      active = false;
    };
  }, [runId, hasDraft]);
  return draft;
}

/** Where each fact came from and how sure Kyudo is, loaded once per new fact. */
function useProvenance(runId: string, factIds: string[]): Record<string, Provenance> {
  const [found, setFound] = useState<Record<string, Provenance>>({});
  const key = factIds.join(",");
  useEffect(() => {
    const missing = key === "" ? [] : key.split(",").filter((factId) => !(factId in found));
    if (missing.length === 0) return;
    let active = true;
    void Promise.allSettled(missing.map((factId) => getFactProvenance(runId, factId))).then((results) => {
      if (!active) return;
      const fresh: Record<string, Provenance> = {};
      results.forEach((result, index) => {
        if (result.status === "fulfilled") fresh[missing[index]] = result.value;
      });
      setFound((before) => ({ ...before, ...fresh }));
    });
    return () => {
      active = false;
    };
    // `found` is read to skip known facts; only new fact ids start a load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId, key]);
  return found;
}
