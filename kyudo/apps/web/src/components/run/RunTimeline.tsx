// Owner: M06 Savita · Phase 2
/**
 * Timeline of a run's events, like a log: oldest first, each with the time since
 * the run started ("0:06"; the full Berlin time is in the tooltip). A step that finished gets
 * its tick, a stop its mark, a step in progress stays quiet. Events that arrive out of order are
 * sorted. An event that did something outside Kyudo (a created GitLab issue) links to it.
 */
import type { JSX } from "react";
import { ProgressIcon } from "@/components/run/ProgressIcon";
import type { RunEvent } from "@/lib/contracts";
import { formatDayTime } from "@/lib/format";

/** Only http(s) links are shown; anything else in an event stays plain text. */
function isWebLink(link: string | null | undefined): link is string {
  if (!link) return false;
  try {
    return ["http:", "https:"].includes(new URL(link).protocol);
  } catch {
    return false;
  }
}

/** Events sorted by time, oldest first; events with the same time keep their order. */
function inTimeOrder(events: RunEvent[]): RunEvent[] {
  return [...events].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

/** Time between two moments as "m:ss", e.g. "0:06" or "2:15". */
function elapsed(fromIso: string, toIso: string): string {
  const seconds = Math.max(0, Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function RunTimeline(props: { events: RunEvent[] }): JSX.Element {
  const events = inTimeOrder(props.events);
  const start = events[0]?.at;

  return (
    <ol aria-label="What happened" className="divide-y divide-line">
      {events.map((event, index) => (
        <li
          key={`${event.at}-${event.agent}-${event.status}-${index}`}
          className="grid grid-cols-[2.75rem_1rem_minmax(0,1fr)] items-start gap-x-3 py-2.5 transition-[opacity,translate] duration-300 ease-ky motion-reduce:transition-none starting:translate-y-1 starting:opacity-0"
        >
          <time dateTime={event.at} title={formatDayTime(event.at)} className="pt-0.5 text-sm text-muted tabular-nums">
            {start ? elapsed(start, event.at) : ""}
          </time>
          <span className="pt-1">
            {event.status === "done" ? <ProgressIcon state="done" className="size-4" /> : null}
            {event.status === "error" ? <ProgressIcon state="stopped" className="size-4" /> : null}
          </span>
          {isWebLink(event.link) ? (
            <a
              href={event.link}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${event.message} (opens in a new tab)`}
              className="text-base text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink"
            >
              {event.message}
            </a>
          ) : (
            <span
              className={`text-base ${event.status === "error" ? "text-no-source" : event.status === "done" ? "text-ink" : "text-muted"}`}
            >
              {event.message}
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}
