"use client";
// Owner: M01 Shiv
/**
 * Behind the scenes: which agent asked the LLM, which server answered, how long it took, and
 * the request exactly as it left Kyudo (people only as P1-P5). Plus the limits Kyudo keeps:
 * SAIA's requests per minute and the VSR server.
 */
import { type JSX, useId, useState } from "react";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import type { LlmCallView, LlmEndpoint } from "@/lib/contracts";
import { agentLabel } from "@/lib/format";
import type { LlmPanelState } from "@/lib/hooks/useLlmPanel";

const SERVER_LABELS: Record<LlmEndpoint, string> = {
  saia: "SAIA (GWDG)",
  vsr: "VSR server (TU Chemnitz)",
  ollama: "Ollama (local)",
  fake: "Practice LLM (no server)",
};

export interface BehindTheScenesProps {
  state: LlmPanelState;
}

/** "2.1 s" */
function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)} s`;
}

export function BehindTheScenes({ state }: BehindTheScenesProps): JSX.Element {
  const headingId = useId();
  const { panel } = state;

  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId} className="text-xl font-semibold text-ink">
        Behind the scenes
      </h2>
      <p className="mt-1 max-w-2xl text-base text-muted">
        Only three steps need language. Every request leaves Kyudo pseudonymised: people are only P1–P5.
      </p>

      {state.status === "loading" ? (
        <div className="mt-4">
          <LoadingState label="Loading the LLM calls" rows={2} />
        </div>
      ) : null}
      {state.status === "error" && panel === null ? (
        <div className="mt-4">
          <ErrorState message={state.error ?? "The LLM calls could not be loaded right now."} />
        </div>
      ) : null}

      {panel ? (
        <>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <SaiaBudget used={panel.saia_used_last_minute} limit={panel.saia_limit_per_minute} />
            <div className={SERVER_CARD}>
              <p className="text-base text-ink">VSR server (TU Chemnitz)</p>
            </div>
          </div>

          {panel.calls.length === 0 ? (
            <div className="mt-4">
              <EmptyState title="No LLM call yet. The Coordinator asks first." />
            </div>
          ) : (
            <ol aria-label="LLM calls" className="mt-4 divide-y divide-line rounded-md border border-line bg-card">
              {panel.calls.map((call, index) => (
                <CallRow key={`${call.at}-${index}`} call={call} answeredBy={answeredInstead(panel.calls, index)} />
              ))}
            </ol>
          )}
          {state.status === "error" ? <p className="mt-3 text-base text-muted">{state.error}</p> : null}
        </>
      ) : null}
    </section>
  );
}

/** SAIA's per-minute budget as a meter: how close Kyudo is to the limit. */
/** The two server cards look alike: the name centred, a short note under it where there is one. */
const SERVER_CARD =
  "flex min-h-[5.5rem] flex-col items-center justify-center rounded-md border border-line bg-card p-5 text-center";

function SaiaBudget(props: { used: number; limit: number }): JSX.Element {
  const nearLimit = props.used / props.limit >= 0.8;
  return (
    <div className={SERVER_CARD}>
      <p className="text-base text-ink">SAIA (GWDG)</p>
      <p
        role="meter"
        aria-label="SAIA requests this minute"
        aria-valuemin={0}
        aria-valuemax={props.limit}
        aria-valuenow={props.used}
        className={["mt-0.5 text-sm", nearLimit ? "text-coral-deep" : "text-muted"].join(" ")}
      >
        ({props.used} of {props.limit} this minute)
      </p>
    </div>
  );
}

/** For a failed call: the server of a later call for the same step that did answer, if any. */
function answeredInstead(calls: LlmCallView[], index: number): LlmEndpoint | null {
  const failed = calls[index];
  if (failed.ok) return null;
  const rescue = calls.slice(index + 1).find((later) => later.ok && later.task === failed.task);
  return rescue?.endpoint ?? null;
}

/** "1 try", "4 tries". */
function triesText(attempts: number): string {
  return `${attempts} ${attempts === 1 ? "try" : "tries"}`;
}

/** One call: what it was for, who asked, how long; the request on demand. The server cards above name the servers. */
function CallRow({ call, answeredBy }: { call: LlmCallView; answeredBy: LlmEndpoint | null }): JSX.Element {
  const [open, setOpen] = useState(false);
  const previewId = useId();
  const facts = [
    call.agent ? agentLabel(call.agent) : null,
    call.ok ? seconds(call.latency_ms) : null,
    call.ok && call.attempts > 1 ? `${call.attempts} tries` : null,
  ].filter(Boolean);

  return (
    <li className="p-5">
      <p className="text-base text-ink">{call.task}</p>
      {facts.length > 0 ? <p className="mt-1 text-sm text-muted">{facts.join(" · ")}</p> : null}
      {call.ok ? null : (
        <p className="mt-1 text-sm text-no-source">
          No answer after {triesText(call.attempts)} ·{" "}
          {answeredBy ? `${SERVER_LABELS[answeredBy]} answered instead` : "the run went on without it"}
        </p>
      )}
      {call.request_preview ? (
        <>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={previewId}
            aria-label={`${open ? "Hide" : "Show"} what was sent for: ${call.task}`}
            onClick={() => setOpen((shown) => !shown)}
            className="press mt-2 min-h-11 px-0 text-base text-muted underline-offset-4 hover:text-ink hover:underline"
          >
            {open ? "Hide what was sent" : "Show what was sent"}
          </button>
          <pre
            id={previewId}
            hidden={!open}
            className="mt-1 max-h-72 overflow-auto rounded-sm border border-line bg-canvas p-3 font-mono text-sm break-words whitespace-pre-wrap text-ink"
          >
            {call.request_preview}
          </pre>
        </>
      ) : null}
    </li>
  );
}
