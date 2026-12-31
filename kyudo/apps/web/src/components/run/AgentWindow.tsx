// Owner: M01 Shiv
/**
 * One reading agent's window while it works: a title bar washed in its colour (what it reads,
 * Working → "Done in 9 s"), the job the Coordinator gave it in serif italic, then what it does,
 * line by line with the time, and every fact it keeps with its number and source. Clicking the
 * window opens it wide (AgentDetail).
 */
import { type JSX, useEffect, useRef } from "react";
import { agentHue } from "@/components/brand/agentHue";
import type { LogLine, ReadingJob } from "@/components/run/runModel";
import { agentLabel, agentReads, formatSeconds, formatTime } from "@/lib/format";

export interface AgentWindowProps {
  job: ReadingJob;
  /** The Coordinator's job for this agent, in its words. */
  ask: string | null;
  onOpen: () => void;
}

export function AgentWindow({ job, ask, onOpen }: AgentWindowProps): JSX.Element {
  const hue = agentHue(job.agent);
  const name = agentLabel(job.agent);
  const log = useRef<HTMLOListElement>(null);

  // Keep the newest line in view while lines arrive.
  useEffect(() => {
    const list = log.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [job.log.length]);

  return (
    <section
      aria-label={`${name}'s window`}
      className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-md border border-line bg-card shadow-card transition-[opacity,translate] duration-500 ease-ky starting:translate-y-2 starting:opacity-0"
    >
      <header className={`flex items-center gap-2 border-b border-line px-3.5 py-2.5 text-sm ${hue.wash}`}>
        <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${hue.solid}`} />
        <h3 className="font-semibold text-graphite">
          <button
            type="button"
            onClick={onOpen}
            className="rounded-sm underline-offset-4 after:absolute after:inset-0 after:content-[''] hover:underline"
          >
            {name}
          </button>
        </h3>
        <span className="truncate text-[12.5px] text-muted">reads {agentReads(job.agent) ?? "its source"}</span>
        <WindowState job={job} check={hue.text} />
      </header>
      {ask ? <p className="ky-aside px-3.5 pt-[9px] pb-0.5 text-[15px] leading-[1.35] text-muted">{ask}</p> : null}
      <ol
        ref={log}
        className="flex min-h-0 flex-1 [scrollbar-width:thin] flex-col gap-1.5 overflow-y-auto overscroll-contain px-3.5 py-1.5 text-[13.5px] leading-[1.4]"
      >
        {job.log.map((line, index) => (
          <LogItem
            key={`${line.at}-${index}`}
            line={line}
            busy={job.status === "working" && index === lastAct(job.log)}
          />
        ))}
      </ol>
      {job.summary ? (
        <footer
          className={[
            "border-t border-line px-3.5 py-2 text-[13px] transition-opacity duration-300 starting:opacity-0",
            job.status === "error" ? "text-no-source" : "text-muted",
          ].join(" ")}
        >
          {job.summary}
        </footer>
      ) : null}
    </section>
  );
}

/** The index of the newest "act" line: the one the agent is busy with (three dots). */
function lastAct(log: LogLine[]): number {
  return log.findLastIndex((line) => line.kind === "act");
}

function WindowState({ job, check }: { job: ReadingJob; check: string }): JSX.Element {
  if (job.status === "done" && job.start && job.end) {
    return (
      <span className="ml-auto text-[12.5px] whitespace-nowrap text-graphite">
        <span aria-hidden="true" className={`mr-[5px] font-bold ${check}`}>
          ✓
        </span>
        Done in {formatSeconds(Date.parse(job.end) - Date.parse(job.start))}
      </span>
    );
  }
  if (job.status === "working") {
    return (
      <span className="ml-auto flex items-center gap-1.5 text-[12.5px] whitespace-nowrap text-muted">
        <span aria-hidden="true" className="ky-pulse" />
        Working
      </span>
    );
  }
  if (job.status === "error") return <span className="ml-auto text-[12.5px] text-no-source">Stopped</span>;
  return <span className="ml-auto text-[12.5px] text-muted">Waiting</span>;
}

function LogItem({ line, busy }: { line: LogLine; busy: boolean }): JSX.Element {
  const enter = "transition-[opacity,translate] duration-300 ease-ky starting:translate-y-1 starting:opacity-0";
  if (line.kind === "fact") {
    return (
      <li className={`flex items-start gap-2.5 rounded-[8px] bg-tint px-[9px] py-[7px] ${enter}`}>
        <span className="ky-badge">{line.number}</span>
        <span className="text-graphite">
          {line.title}
          <small className="block text-xs text-muted">{line.source}</small>
        </span>
      </li>
    );
  }
  return (
    <li className={`flex gap-2.5 ${enter}`}>
      <time dateTime={line.at} className="shrink-0 pt-px text-xs text-muted tabular-nums">
        {formatTime(line.at, true)}
      </time>
      <span className="text-graphite">
        {line.text}
        {busy ? (
          <span aria-hidden="true" className="ky-dots ml-[5px] inline-flex gap-[3px] align-[2px]">
            <span className="size-1 rounded-full bg-muted" />
            <span className="size-1 rounded-full bg-muted" />
            <span className="size-1 rounded-full bg-muted" />
          </span>
        ) : null}
      </span>
    </li>
  );
}
