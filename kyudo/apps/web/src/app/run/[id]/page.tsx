// Owner: M06 Savita · Phase 2 (research-notebook design by M01 Shiv)
"use client";

/**
 * /run/[id]: the live run as a research notebook. The band says when it started, the goal, one
 * line on what happens now, the five steps and the shared memory's count. On the left the rail:
 * the Coordinator, the reading agents on one time axis, then Meeting, Communication, the GitLab
 * issues and the Evidence Checker. On the right, while the agents read, one window per agent fills
 * line by line (click one to open it wide); afterwards the notebook: the draft on ruled lines with
 * its sources in the margin, and "Review the draft". Under it, behind the scenes: what happened
 * in time order and every call to the language model.
 */
import Link from "next/link";
import { useParams } from "next/navigation";
import { type JSX, Suspense, useCallback, useEffect, useState } from "react";
import { KyudoBot } from "@/components/brand/KyudoBot";
import { AgentDetail } from "@/components/run/AgentDetail";
import { AgentWindow } from "@/components/run/AgentWindow";
import { BehindTheScenes } from "@/components/run/BehindTheScenes";
import { MemoryBar, RunHeader } from "@/components/run/RunHeader";
import { RunNotebook } from "@/components/run/RunNotebook";
import { RunRail } from "@/components/run/RunRail";
import { RunTimeline } from "@/components/run/RunTimeline";
import { notebookSteps, runModel, runStatusLine, windowSpans } from "@/components/run/runModel";
import { callsByAgent, factsByAgent } from "@/components/run/trace";
import { ErrorState, LoadingState } from "@/components/ui/states";
import { ApiError, getRun } from "@/lib/api";
import type { PlanTask, RunAgentName, RunDetail, RunState, RunSummary } from "@/lib/contracts";
import { formatStarted } from "@/lib/format";
import { useLlmPanel } from "@/lib/hooks/useLlmPanel";
import { usePacedEvents } from "@/lib/hooks/usePacedEvents";
import { type RunEventsState, useRunEvents } from "@/lib/hooks/useRunEvents";
import { useRunGraph } from "@/lib/hooks/useRunGraph";

type Loaded = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; detail: RunDetail };
const TITLE = "ky-display text-[2.125rem] text-ink";
/** Column spans of the reading windows, written out whole for Tailwind. */
const SPAN: Record<number, string> = { 2: "col-span-6 lg:col-span-2", 3: "col-span-6 lg:col-span-3", 6: "col-span-6" };

/**
 * Where the run is right now. A finished or failed run stays so. Once the Evidence Checker is
 * done the run waits for approval. While events stream in, agents are at work; without live
 * events (stream stopped or not started) the saved state is the best we know.
 */
function currentState(run: RunSummary, events: RunEventsState, checked: boolean): RunState {
  if (run.status === "done" || run.status === "failed") return run.status;
  if (checked) return "awaiting_approval";
  if (events.events.length > 0 && (events.status === "live" || events.status === "connecting")) return "running";
  return run.status;
}

/** The page frame. The run id is only known in the browser, so the content waits inside Suspense. */
export default function RunPage(): JSX.Element {
  return (
    <main className="flex w-full flex-1 flex-col">
      <Suspense fallback={<RunLoading />}>
        <RunPageContent />
      </Suspense>
    </main>
  );
}

/** Title and quiet placeholder rows while the run is not here yet. */
function RunLoading(): JSX.Element {
  return (
    <div className="px-5 pt-5 sm:px-10">
      <h1 className={TITLE}>Run</h1>
      <div className="mt-10 max-w-3xl">
        <LoadingState label="Loading the run" rows={2} />
      </div>
    </div>
  );
}

/** Reads the run id from the address, loads the run and follows its live events. */
function RunPageContent(): JSX.Element {
  const { id } = useParams<{ id: string }>();
  const stream = useRunEvents(id);
  const [loaded, setLoaded] = useState<Loaded>({ kind: "loading" });

  const loadRun = useCallback(() => {
    getRun(id)
      .then((detail) => setLoaded({ kind: "ready", detail }))
      .catch((error: unknown) =>
        setLoaded({
          kind: "error",
          message: error instanceof ApiError ? error.message : "This run could not be loaded. Please try again.",
        }),
      );
  }, [id]);

  useEffect(loadRun, [loadRun]);

  // The page may open while the Coordinator is still planning: once it reports its plan,
  // load the run once more (quietly, keeping what is shown) so the plan appears.
  const planReported = stream.events.some((event) => event.agent === "coordinator" && event.status === "done");
  const planMissing = loaded.kind === "ready" && loaded.detail.plan === null;
  useEffect(() => {
    if (!planReported || !planMissing) return;
    let active = true;
    getRun(id)
      .then((detail) => {
        if (active && detail.plan !== null) setLoaded({ kind: "ready", detail });
      })
      .catch(() => undefined); // the page keeps what it shows; the live events go on
    return () => {
      active = false;
    };
  }, [id, planReported, planMissing]);

  return (
    <>
      {loaded.kind === "loading" ? <RunLoading /> : null}

      {loaded.kind === "error" ? (
        <div className="px-5 pt-5 sm:px-10">
          <h1 className={TITLE}>Run</h1>
          <div className="mt-10 max-w-2xl space-y-4">
            <ErrorState
              message={loaded.message}
              onRetry={() => {
                setLoaded({ kind: "loading" });
                loadRun();
              }}
            />
            <Link href="/runs" className="link-draw inline-flex min-h-11 items-center text-base text-ink">
              Back to all runs
            </Link>
          </div>
        </div>
      ) : null}

      {loaded.kind === "ready" ? <RunView runId={id} detail={loaded.detail} stream={stream} /> : null}
    </>
  );
}

function RunView(props: { runId: string; detail: RunDetail; stream: RunEventsState }): JSX.Element {
  const { runId, detail } = props;
  const { run, plan } = detail;
  // A run that is still going when the page opens plays out at a readable pace; a finished one opens whole.
  const [pace] = useState(() => run.status === "queued" || run.status === "running");
  const stream = { ...props.stream, events: usePacedEvents(props.stream.events, pace) };
  const model = runModel(stream.events, plan);
  const state = currentState(run, stream, model.phase === "ready");
  const working = state === "queued" || state === "running";
  const llm = useLlmPanel(runId, working);
  const graph = useRunGraph(runId, working);
  const [open, setOpen] = useState<RunAgentName | null>(null);
  const closeWindow = useCallback(() => setOpen(null), []);

  const calls = callsByAgent(llm.panel);
  const memory = factsByAgent(graph.elements);
  const tasks = new Map<string, PlanTask>(plan?.tasks.map((task) => [task.agent, task]) ?? []);
  const final = state === "awaiting_approval" || state === "done";
  const notebook = final || ["write", "check", "ready"].includes(model.phase);
  const noLiveEvents = stream.events.length === 0 && stream.status === "error";
  const status = runStatusLine(model, state);
  const opened = open ? model.jobs.find((job) => job.agent === open) : undefined;
  const stopped = model.phase === "stopped" || state === "failed";
  // While the agents read, a phone shows them as cards on the rail; the wide windows are for desktops.
  const windows = !stopped && !notebook && model.jobs.length > 0;

  return (
    <>
      <RunHeader
        started={formatStarted(run.created_at)}
        goal={run.goal}
        status={status}
        steps={notebookSteps(model, state)}
        facts={model.facts}
        memoryHref={`/memory/${runId}`}
      />

      <div className="grid grid-cols-1 lg:h-[calc(100dvh-4rem-8.25rem)] lg:min-h-[36rem] lg:grid-cols-[20.625rem_minmax(0,1fr)]">
        <RunRail
          model={model}
          plannedJobs={plan?.tasks.length ?? null}
          planCalls={calls.get("coordinator")?.length ?? 0}
          open={open}
          onOpen={(agent) => setOpen((current) => (current === agent ? null : agent))}
        />

        <div
          className={`relative min-w-0 border-t border-line lg:overflow-y-auto lg:border-t-0 ${windows ? "max-lg:border-t-0" : ""}`}
        >
          {stopped ? (
            <div className="max-w-2xl space-y-4 px-5 py-8 sm:px-10">
              <ErrorState message={model.coordinator.message ?? "This run stopped. Please start it again."} />
              <Link href="/goal" className="link-draw inline-flex min-h-11 items-center text-base text-ink">
                Start a new goal
              </Link>
            </div>
          ) : notebook ? (
            <RunNotebook
              runId={runId}
              plan={plan}
              ready={final || model.phase === "ready"}
              approved={state === "done"}
              writing={status}
              reading={model.jobs.flatMap((job) => job.log.filter((line) => line.kind === "fact"))}
            />
          ) : model.jobs.length === 0 ? (
            <div className="flex h-full min-h-72 flex-col items-center justify-center gap-4 px-5 text-center">
              <KyudoBot size={72} mood="thinking" />
              <p className="ky-aside text-lg text-muted">
                {noLiveEvents ? (stream.error ?? "Live updates stopped.") : "The Coordinator is reading your goal."}
              </p>
            </div>
          ) : (
            <div className="grid h-full grid-cols-6 gap-4 px-5 pt-[1.125rem] pb-5 max-lg:hidden sm:px-[1.375rem] lg:grid-rows-2">
              {model.jobs.map((job, index) => (
                <div
                  key={job.agent}
                  className={`${SPAN[windowSpans(model.jobs.length)[index]] ?? SPAN[6]} flex min-h-64 flex-col lg:min-h-0`}
                >
                  <AgentWindow
                    job={job}
                    ask={tasks.get(job.agent)?.instruction ?? null}
                    onOpen={() => setOpen(job.agent)}
                  />
                </div>
              ))}
            </div>
          )}

          {opened ? (
            <AgentDetail
              runId={runId}
              job={opened}
              task={tasks.get(opened.agent) ?? null}
              calls={calls.get(opened.agent) ?? []}
              memoryFacts={memory.get(opened.agent) ?? []}
              onClose={closeWindow}
            />
          ) : null}
        </div>
      </div>

      <MemoryBar facts={model.facts} href={`/memory/${runId}`} />

      <div className="border-t border-line px-5 pt-14 pb-24 sm:px-10">
        <h2 className="ky-display text-[1.75rem] text-ink">Behind the scenes</h2>
        <p className="mt-1 max-w-2xl text-base text-muted">
          Everything that happened in this run, in time order, and every call to the language model.
        </p>
        <div className="mt-8 grid items-start gap-x-12 gap-y-14 lg:grid-cols-2">
          <section aria-labelledby="timeline-heading">
            <h3 id="timeline-heading" className="font-heading text-xl font-semibold text-ink">
              What happened
            </h3>
            <div className="mt-4 rounded-md border border-line bg-card px-4 py-1">
              {stream.events.length > 0 ? (
                <RunTimeline events={stream.events} />
              ) : (
                <p className="py-4 text-base text-muted">
                  {noLiveEvents ? "No live updates for this run." : "The first update arrives in a moment."}
                </p>
              )}
            </div>
            {stream.events.length > 0 && stream.status === "error" ? (
              <p className="mt-4 text-base text-muted">{stream.error}</p>
            ) : null}
          </section>
          <BehindTheScenes state={llm} />
        </div>
      </div>
    </>
  );
}
