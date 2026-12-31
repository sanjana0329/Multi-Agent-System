// Owner: M01 Shiv
/**
 * The rail on the left of a run: the Coordinator and its plan, then "Reading, all at once" with
 * one lane per reading agent on one time axis (same start, own pace), then what follows: Meeting,
 * Communication, the GitLab issues and the Evidence Checker. Each agent is an article with its
 * name and its state in words; a reading agent opens its window when clicked.
 */
import type { JSX } from "react";
import { KyudoBot } from "@/components/brand/KyudoBot";
import { agentHue } from "@/components/brand/agentHue";
import {
  type FollowUp,
  type JobStatus,
  type ReadingJob,
  type RunModel,
  jobGlance,
  laneSpan,
} from "@/components/run/runModel";
import type { RunAgentName } from "@/lib/contracts";
import { agentLabel, formatTime } from "@/lib/format";

export interface RunRailProps {
  model: RunModel;
  /** Jobs in the plan, once it exists. */
  plannedJobs: number | null;
  /** Calls the Coordinator made to the language model for the plan. */
  planCalls: number;
  /** The agent whose window is open. */
  open: RunAgentName | null;
  onOpen: (agent: RunAgentName) => void;
}

const FOLLOW_UP_NAMES: Record<FollowUp["key"], string> = {
  meeting: "Meeting",
  communication: "Communication",
  issues: "Issues",
  evidence: "Evidence Checker",
};

/** Shown after the name in the rail, so it reads "Meeting agent" like the reading agents. */
const FOLLOW_UP_SUFFIX: Record<FollowUp["key"], string> = {
  meeting: " agent",
  communication: " agent",
  issues: "",
  evidence: "",
};

/** The issues row has its own olive hue (no agent of its own); the others take their agent's. */
const FOLLOW_UP_DOT: Record<FollowUp["key"], string> = {
  meeting: "bg-agent-meeting",
  communication: "bg-agent-communication",
  issues: "bg-agent-issues",
  evidence: "bg-agent-evidence",
};

const STATE_WORD: Record<JobStatus, string> = {
  waiting: "Waiting",
  working: "Working",
  done: "Done",
  error: "Stopped",
};

export function RunRail({ model, plannedJobs, planCalls, open, onOpen }: RunRailProps): JSX.Element {
  return (
    <section
      aria-label="Agents"
      className="min-w-0 border-line px-5 py-[1.125rem] sm:px-6 lg:overflow-y-auto lg:border-r"
    >
      <Coordinator model={model} plannedJobs={plannedJobs} planCalls={planCalls} />

      <h2 className="ky-aside mt-3.5 mb-1 text-base text-muted">Reading, all at once</h2>
      {model.jobs.map((job) => (
        <JobRow key={job.agent} job={job} axis={model.axis} open={open === job.agent} onOpen={onOpen} />
      ))}
      {model.axis ? (
        <p
          aria-hidden="true"
          className="mt-[7px] ml-4 flex justify-between text-[11.5px] text-muted tabular-nums max-lg:hidden"
        >
          <span>{formatTime(model.axis.from, true)}</span>
          <span>same start, own pace</span>
          <span>{formatTime(model.axis.to, true)}</span>
        </p>
      ) : null}

      <h2 className="ky-aside mt-3.5 mb-1 text-base text-muted">Then</h2>
      {model.then.map((row) => (
        <FollowUpRow key={row.key} row={row} />
      ))}
    </section>
  );
}

function Coordinator({ model, plannedJobs, planCalls }: Omit<RunRailProps, "open" | "onOpen">): JSX.Element {
  const { status, message } = model.coordinator;
  let said = "Waiting to plan the work";
  if (status === "working") said = "Planning the work";
  if (status === "error") said = message ?? "Could not plan the work";
  if (status === "done" || plannedJobs !== null) {
    const jobs = plannedJobs ?? 0;
    const calls = planCalls > 0 ? ` with ${planCalls} language-model ${planCalls === 1 ? "call" : "calls"}` : "";
    said = `Planned ${jobs} ${jobs === 1 ? "job" : "jobs"}${calls}.${planCalls > 0 ? " Names were hidden as P1 to P5." : ""}`;
  }
  return (
    <article aria-label="Coordinator" className="flex items-start gap-3 border-b border-line pb-3.5">
      <KyudoBot size={36} mood={status === "working" ? "thinking" : "idle"} className="shrink-0" />
      <div className="min-w-0">
        <h3 className="font-heading text-base font-semibold text-ink">
          Coordinator
          <span className="sr-only">, {STATE_WORD[status]}</span>
        </h3>
        <p
          className={["min-h-9 text-[13px] leading-[1.4]", status === "error" ? "text-no-source" : "text-muted"].join(
            " ",
          )}
        >
          {said}
        </p>
      </div>
    </article>
  );
}

function JobRow(props: {
  job: ReadingJob;
  axis: RunModel["axis"];
  open: boolean;
  onOpen: (agent: RunAgentName) => void;
}): JSX.Element {
  const { job, axis, open, onOpen } = props;
  const hue = agentHue(job.agent);
  const span = axis ? laneSpan(job, axis) : null;
  const name = agentLabel(job.agent);
  const glance = jobGlance(job);
  return (
    // On a phone each agent is a small card, as on the board; on a wide screen a ruled lane.
    <article
      aria-label={name}
      className="relative border-line pt-[9px] pb-2.5 max-lg:mt-2.5 max-lg:rounded-xl max-lg:border max-lg:bg-card max-lg:px-3.5 max-lg:pt-3 max-lg:pb-3.5 lg:border-b"
    >
      <div className="flex min-h-7 items-center gap-2 text-sm max-lg:text-base">
        <span
          aria-hidden="true"
          className={`size-2 shrink-0 rounded-full ${hue.solid} ${job.status === "working" ? "motion-safe:animate-pulse" : ""}`}
        />
        <h3 className="font-semibold text-graphite">
          {/* The whole row opens the window; the heading keeps only the agent's name. */}
          <button
            type="button"
            aria-expanded={open}
            onClick={() => onOpen(job.agent)}
            className="rounded-sm underline-offset-4 after:absolute after:inset-0 after:content-[''] hover:underline"
          >
            {name} agent
          </button>
        </h3>
        <span className="ml-auto flex items-center gap-1.5 text-[12.5px] text-muted max-lg:text-[0.9375rem]">
          {job.status === "working" ? <span aria-hidden="true" className="ky-pulse size-1.5 lg:hidden" /> : null}
          {job.status === "done" ? (
            <svg aria-hidden="true" viewBox="0 0 12 12" className="size-3 text-agent-teaching lg:hidden">
              <path
                d="M2.5 6.3 5 8.6 9.6 3.6"
                className="fill-none stroke-current"
                strokeWidth={1.7}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          ) : null}
          <span>
            <JobState job={job} />
          </span>
        </span>
      </div>
      {glance.now ? <p className="mt-1 text-[0.9375rem] leading-[1.4] text-graphite lg:hidden">{glance.now}</p> : null}
      {glance.fact ? (
        <p className="mt-2.5 flex items-start gap-2.5 rounded-[10px] bg-tint px-3 py-2.5 text-[0.9375rem] leading-[1.4] text-graphite lg:hidden">
          <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-[5px] bg-ink px-1 text-xs font-semibold text-on-ink tabular-nums">
            {glance.fact.number}
          </span>
          <span className="min-w-0">
            {glance.fact.title}
            <small className="block text-sm text-muted">{glance.fact.source}</small>
          </span>
        </p>
      ) : null}
      {job.status === "error" && job.summary ? (
        <p className="mt-1 ml-4 text-[12.5px] leading-snug text-no-source">{job.summary}</p>
      ) : null}
      <svg
        aria-hidden="true"
        className="mt-2 ml-4 block h-1.5 w-[calc(100%-1rem)] overflow-visible max-lg:mt-3 max-lg:ml-0 max-lg:w-full"
      >
        <rect width="100%" height="6" rx="3" className="fill-line" />
        {span ? (
          <rect
            x={`${span.x * 100}%`}
            width={`${span.width * 100}%`}
            height="6"
            rx="3"
            className={[
              "transition-[width] duration-500 ease-ky motion-reduce:transition-none",
              job.status === "error" ? "fill-no-source" : hue.fill,
            ].join(" ")}
          />
        ) : null}
      </svg>
    </article>
  );
}

/** "Waiting", "Working", "Done, 2 facts" or "Stopped": the word alone in its own element. */
function JobState({ job }: { job: ReadingJob }): JSX.Element {
  if (job.status === "done") {
    return (
      <>
        <span>Done</span>, {job.facts} {job.facts === 1 ? "fact" : "facts"}
      </>
    );
  }
  return <span className={job.status === "error" ? "text-no-source" : undefined}>{STATE_WORD[job.status]}</span>;
}

function FollowUpRow({ row }: { row: FollowUp }): JSX.Element {
  return (
    <article
      aria-label={FOLLOW_UP_NAMES[row.key]}
      className="flex items-baseline gap-2.5 border-b border-line py-[7px] text-[13.5px]"
    >
      <span
        aria-hidden="true"
        className={`size-2 shrink-0 translate-y-[-1px] rounded-full ${FOLLOW_UP_DOT[row.key]} ${row.status === "working" ? "motion-safe:animate-pulse" : ""}`}
      />
      <div className="min-w-0">
        <h3 className="flex items-center gap-[7px] font-semibold text-graphite">
          {FOLLOW_UP_NAMES[row.key]}
          {FOLLOW_UP_SUFFIX[row.key]}
          {row.status === "working" ? <span aria-hidden="true" className="ky-pulse size-1.5" /> : null}
          <span className="sr-only">
            , <span>{STATE_WORD[row.status]}</span>
          </span>
        </h3>
        <p
          className={["text-[12.5px] leading-snug", row.status === "error" ? "text-no-source" : "text-muted"].join(" ")}
        >
          {row.text}
        </p>
      </div>
    </article>
  );
}
