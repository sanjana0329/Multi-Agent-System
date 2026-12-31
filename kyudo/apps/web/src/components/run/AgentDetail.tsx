"use client";

// Owner: M01 Shiv
/**
 * One agent's window opened wide, over the right of the run: what the Coordinator asked (with
 * its keywords), what the agent is doing, what it kept so far and how sure Kyudo is about each
 * fact, and whether a language model was used (with the request as it left Kyudo, names hidden).
 * Esc or "Close" closes it and gives the focus back.
 */
import { type JSX, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { agentHue } from "@/components/brand/agentHue";
import type { ReadingJob } from "@/components/run/runModel";
import type { TraceFact } from "@/components/run/trace";
import { ConfidenceMeter } from "@/components/ui/ConfidenceMeter";
import { getFactProvenance } from "@/lib/api";
import type { LlmCallView, PlanTask } from "@/lib/contracts";
import { agentLabel, agentReads, formatSeconds, formatTime, jobWindow } from "@/lib/format";

export interface AgentDetailProps {
  runId: string;
  job: ReadingJob;
  task: PlanTask | null;
  calls: LlmCallView[];
  /** The agent's facts in the shared memory (ids for "how sure"). */
  memoryFacts: TraceFact[];
  onClose: () => void;
}

const ENDPOINTS: Record<LlmCallView["endpoint"], string> = {
  saia: "SAIA (GWDG)",
  vsr: "the VSR server",
  ollama: "a local model",
  fake: "the test model",
};

export function AgentDetail({ runId, job, task, calls, memoryFacts, onClose }: AgentDetailProps): JSX.Element {
  const hue = agentHue(job.agent);
  const name = agentLabel(job.agent);
  const titleId = useId();
  const close = useRef<HTMLButtonElement>(null);
  const sure = useConfidence(runId, memoryFacts);

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    close.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      opener?.focus();
    };
  }, [onClose]);

  const keywords = [
    ...(Array.isArray(task?.parameters.keywords) ? task.parameters.keywords.filter((k) => typeof k === "string") : []),
    ...(task ? [jobWindow(task.parameters)].filter((w): w is string => w !== null) : []),
  ];
  const acts = job.log.filter((line) => line.kind === "act");
  const facts = job.log.filter((line) => line.kind === "fact");

  return (
    <div
      role="dialog"
      aria-labelledby={titleId}
      className="fixed inset-0 z-30 flex flex-col overflow-hidden border-line bg-card shadow-raised transition-[opacity,translate] duration-300 ease-ky lg:absolute lg:inset-auto lg:top-3.5 lg:right-[1.125rem] lg:bottom-3.5 lg:w-[36.875rem] lg:rounded-lg lg:border starting:translate-x-4 starting:opacity-0"
    >
      <header
        className={`flex items-center gap-2 border-b border-line px-[1.125rem] py-[13px] text-[15px] ${hue.wash}`}
      >
        <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${hue.solid}`} />
        <h2 id={titleId} className="font-semibold text-graphite">
          {name}
        </h2>
        <span className="truncate text-[12.5px] text-muted">reads {agentReads(job.agent) ?? "its source"}</span>
        <span className="ml-auto text-[12.5px] whitespace-nowrap text-muted">
          {job.status === "working" ? (
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true" className="ky-pulse" />
              Working
            </span>
          ) : job.status === "done" && job.start && job.end ? (
            `Done in ${formatSeconds(Date.parse(job.end) - Date.parse(job.start))}`
          ) : job.status === "error" ? (
            <span className="text-no-source">Stopped</span>
          ) : (
            "Waiting"
          )}
        </span>
        <button
          ref={close}
          type="button"
          onClick={onClose}
          className="press ml-3.5 min-h-8 rounded-sm px-1 text-[13px] font-medium text-ink"
        >
          Close
        </button>
      </header>

      <div className="flex-1 overflow-y-auto px-[1.375rem] pt-1.5 pb-[1.125rem]">
        <Part title="What the Coordinator asked">
          <p className="ky-aside text-lg leading-[1.35] text-graphite">{task?.instruction ?? "No job yet."}</p>
          {keywords.length > 0 ? (
            <ul className="mt-2 flex flex-wrap gap-2">
              {keywords.map((word) => (
                <li key={word} className="rounded-chip bg-tint px-2.5 py-0.5 text-[12.5px] text-ink">
                  {word}
                </li>
              ))}
            </ul>
          ) : null}
        </Part>

        <Part title="What it is doing">
          {acts.length > 0 ? (
            <ol className="flex flex-col gap-[7px] text-[13.5px] leading-[1.4]">
              {acts.map((line, index) => (
                <li key={`${line.at}-${index}`} className="flex gap-2.5">
                  <time dateTime={line.at} className="shrink-0 pt-px text-xs text-muted tabular-nums">
                    {formatTime(line.at, true)}
                  </time>
                  <span className="text-graphite">{line.text}</span>
                </li>
              ))}
              {job.summary ? (
                <li className={["pl-[4.25rem]", job.status === "error" ? "text-no-source" : "text-graphite"].join(" ")}>
                  {job.summary}
                </li>
              ) : null}
            </ol>
          ) : job.summary ? (
            <p className={job.status === "error" ? "text-sm text-no-source" : "text-sm text-graphite"}>{job.summary}</p>
          ) : (
            <p className="text-sm text-muted">
              {job.status === "working" ? "Reading its source." : "It starts once the Coordinator has made the plan."}
            </p>
          )}
        </Part>

        <Part title="What it kept so far">
          {facts.length > 0 ? (
            <ul className="grid gap-2">
              {facts.map((fact) => {
                const confidence = sure.get(fact.title);
                return (
                  <li
                    key={fact.number}
                    className="flex items-start gap-2.5 rounded-[8px] bg-tint px-[11px] py-[9px] text-[13.5px]"
                  >
                    <span className="ky-badge">{fact.number}</span>
                    <span className="min-w-0 text-graphite">
                      {fact.title}
                      <small className="block text-xs text-muted">{fact.source}</small>
                      {confidence !== undefined ? (
                        <span className="mt-1.5 block">
                          <ConfidenceMeter value={confidence} label="How sure" />
                        </span>
                      ) : null}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted">Nothing kept yet. Every fact it keeps shows up here with its source.</p>
          )}
        </Part>

        <Part title="Language model">
          {calls.length === 0 ? (
            <p className="text-sm text-muted">Not used for this job. Reading and sorting are plain code.</p>
          ) : (
            <ul className="grid gap-3 text-sm text-graphite">
              {calls.map((call) => (
                <li key={`${call.at}-${call.task}`}>
                  {call.task}: {call.model} on {ENDPOINTS[call.endpoint]}, {formatSeconds(call.latency_ms)}
                  {call.ok ? "" : " (no usable answer)"}
                  {call.request_preview ? (
                    <code className="mt-[3px] block rounded-[6px] border border-line bg-canvas px-2 py-[5px] font-mono text-[12.5px] leading-[1.4] break-all text-muted">
                      {call.request_preview}
                    </code>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </Part>
      </div>
    </div>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }): JSX.Element {
  return (
    <section>
      <h3 className="ky-aside mt-3.5 mb-1.5 text-[15px] text-muted">{title}</h3>
      {children}
    </section>
  );
}

/** How sure Kyudo is about each of the agent's facts, by title; loaded once the window opens. */
function useConfidence(runId: string, memoryFacts: TraceFact[]): Map<string, number> {
  const [sure, setSure] = useState<Map<string, number>>(new Map());
  const ids = memoryFacts.map((fact) => fact.id).join(",");
  useEffect(() => {
    if (ids === "") return;
    let active = true;
    const facts = memoryFacts;
    void Promise.allSettled(facts.map((fact) => getFactProvenance(runId, fact.id))).then((results) => {
      if (!active) return;
      const found = new Map<string, number>();
      results.forEach((result, index) => {
        if (result.status === "fulfilled") found.set(facts[index].label, result.value.confidence);
      });
      setSure(found);
    });
    return () => {
      active = false;
    };
    // The ids say when the facts changed; the array itself is new on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId, ids]);
  return sure;
}
