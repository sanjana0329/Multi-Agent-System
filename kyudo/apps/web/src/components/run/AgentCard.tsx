// Owner: M06 Savita · Phase 2
/**
 * One agent's card in the run's trace, like the steps of a deep-research view: what the agent
 * reads for its job, what it did so far and what it is doing now, the facts it found with the
 * place each came from, and the language model calls it made. Waiting says what it waits for,
 * working shows the live line with dots, a stop says why in one line while the others go on.
 */
import clsx from "clsx";
import type { JSX } from "react";
import { AgentIcon } from "@/components/brand/AgentIcon";
import { agentHue } from "@/components/brand/agentHue";
import { ProgressIcon } from "@/components/run/ProgressIcon";
import { type StepState, type TraceFact, countsFindings } from "@/components/run/trace";
import type { LlmCallView, RunEvent } from "@/lib/contracts";
import { agentLabel, formatSeconds } from "@/lib/format";

type AgentStatus = RunEvent["status"];

interface StateLook {
  /** The word people read; icon and colours only repeat it. */
  word: string;
  icon: StepState;
  pill: string;
  card: string;
}

const LOOKS: Record<AgentStatus, StateLook> = {
  waiting: { word: "Waiting", icon: "next", pill: "bg-sunken text-muted", card: "border-line" },
  working: {
    word: "Working",
    icon: "active",
    pill: "bg-coral-tint text-coral-deep",
    card: "border-coral/45 shadow-coral",
  },
  done: { word: "Done", icon: "done", pill: "bg-verified-tint text-verified", card: "border-line" },
  error: { word: "Stopped", icon: "stopped", pill: "bg-no-source-tint text-no-source", card: "border-no-source/40" },
};

/** Fixed delays (Tailwind needs whole class names), so facts are written in one after another. */
const ONE_AFTER_ANOTHER = [
  "[animation-delay:0ms]",
  "[animation-delay:80ms]",
  "[animation-delay:160ms]",
  "[animation-delay:240ms]",
];
const PLACEHOLDERS = ["w-28 [animation-delay:0ms]", "w-36 [animation-delay:200ms]", "w-24 [animation-delay:400ms]"];

/** What a waiting agent waits for, so people see the order of the work. */
function waitingFor(agent: string): string {
  if (agent === "communication") return "Starts once the facts are in.";
  if (agent === "evidence") return "Starts once the draft is written.";
  return "Starts once the Coordinator sends its job.";
}

/** "1 finding" / "4 findings", or nothing when the count means something else or the agent is not done. */
function findingLine(agent: string, status: AgentStatus, count: number): string | null {
  if (status !== "done" || !countsFindings(agent)) return null;
  return `${count} ${count === 1 ? "finding" : "findings"}`;
}

/** At most this many facts are listed on the card; the shared memory has all of them. */
const MOST_FACTS = 4;

export interface AgentCardProps {
  agent: string;
  status: AgentStatus;
  findingCount: number;
  /** The finding that matters most, written large. */
  headline?: string;
  /** What the agent says right now (its newest event). */
  message?: string;
  /** What it works with for its job, e.g. "Reads GitLab for the last 7 days." */
  job?: string | null;
  /** What it said before its newest message, oldest first. */
  history?: string[];
  /** Facts it found, each with the place it came from. */
  facts?: TraceFact[];
  /** Its calls to the language model. */
  calls?: LlmCallView[];
}

export function AgentCard(props: AgentCardProps): JSX.Element {
  const { agent, status } = props;
  const look = LOOKS[status];
  const hue = agentHue(agent);
  const name = agentLabel(agent);
  const findings = findingLine(agent, status, props.findingCount);
  const facts = props.facts ?? [];
  const more = facts.length - MOST_FACTS;
  const working = status === "working";

  return (
    <article
      aria-label={name}
      className={clsx(
        "rounded-md border bg-card p-5 shadow-card transition-[border-color,box-shadow] duration-500 ease-ky",
        look.card,
      )}
    >
      <div className="flex items-start gap-3.5">
        <span
          aria-hidden="true"
          className={clsx("relative grid size-11 shrink-0 place-items-center rounded-full", hue.soft, hue.text)}
        >
          {working ? <span className="ky-breathe absolute -inset-1 rounded-full border-2 border-current" /> : null}
          <AgentIcon agent={agent} className="size-5" />
        </span>
        <div className="min-w-0 flex-1 pt-0.5">
          <h3 className="text-lg leading-snug font-semibold text-ink">{name}</h3>
          {props.job ? <p className="mt-0.5 text-sm text-muted">{props.job}</p> : null}
        </div>
        <p
          className={clsx(
            "inline-flex shrink-0 items-center gap-1.5 rounded-chip py-1 pr-3 pl-2 text-sm font-medium transition-colors duration-500",
            look.pill,
          )}
        >
          <ProgressIcon state={look.icon} className="size-4" />
          {look.word}
        </p>
      </div>

      <ol className="mt-4 space-y-2 border-t border-line pt-4">
        {(props.history ?? []).map((line, index) => (
          <li key={`${line}-${index}`} className="flex items-start gap-2.5 text-base text-muted">
            <ProgressIcon state="done" className="mt-1 size-4 opacity-70" />
            <span>{line}</span>
          </li>
        ))}
        {props.message ? (
          <li className="flex items-start gap-2.5 text-base text-ink">
            <ProgressIcon state={look.icon} className="mt-1 size-4" />
            <span className={status === "error" ? "text-no-source" : undefined}>
              {props.message}
              {working ? (
                <span aria-hidden="true" className="ky-dots ml-0.5 text-coral-deep">
                  <span>.</span>
                  <span>.</span>
                  <span>.</span>
                </span>
              ) : null}
            </span>
          </li>
        ) : (
          <li className="flex items-start gap-2.5 text-base text-muted">
            <ProgressIcon state="next" className="mt-1 size-4" />
            <span>{waitingFor(agent)}</span>
          </li>
        )}
      </ol>

      {props.headline ? <p className="mt-3 text-base font-medium text-ink">{props.headline}</p> : null}

      {facts.length > 0 ? (
        <ul aria-label={`Facts ${name} found`} className="mt-4 flex flex-wrap gap-2">
          {facts.slice(0, MOST_FACTS).map((fact, index) => (
            <li
              key={fact.id}
              className={clsx(
                "ky-write inline-flex max-w-full items-center gap-2 rounded-sm border border-line bg-canvas py-1 pr-2.5 pl-2 text-sm",
                ONE_AFTER_ANOTHER[index],
              )}
            >
              <span aria-hidden="true" className={clsx("size-1.5 shrink-0 rounded-full", hue.solid)} />
              <span className="truncate text-ink">{fact.label}</span>
              {fact.source ? <span className="shrink-0 text-muted">{fact.source}</span> : null}
            </li>
          ))}
          {more > 0 ? <li className="self-center px-1 text-sm text-muted">and {more} more</li> : null}
        </ul>
      ) : working && countsFindings(agent) ? (
        <div aria-hidden="true" className="mt-4 flex gap-2">
          {PLACEHOLDERS.map((look) => (
            <span key={look} className={clsx("ky-breathe h-7 rounded-sm bg-sunken", look)} />
          ))}
        </div>
      ) : null}

      {(props.calls ?? []).map((call) => (
        <p key={`${call.task}-${call.at}`} className="mt-3 flex items-start gap-2.5 text-sm text-muted">
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinejoin="round"
            className="mt-0.5 size-4 shrink-0"
          >
            <path d="M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z" />
          </svg>
          <span>
            Asked the language model: {call.task.toLowerCase()}, answered in {formatSeconds(call.latency_ms)}
            {call.attempts > 1 ? ` after ${call.attempts} tries` : ""}.
          </span>
        </p>
      ))}

      {findings ? <p className="mt-3 text-sm font-medium text-ink tabular-nums">{findings}</p> : null}
    </article>
  );
}
