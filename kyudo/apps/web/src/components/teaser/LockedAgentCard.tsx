// Owner: M04 Khushi · Phase 3 (the board's sealed card: M01 Shiv)
/**
 * One of the two arrows still in the quiver, as on the design board: a white card with a coral
 * lock in a ring, "Agent 8" in serif and the day it opens. The name and promise stay unsaid until
 * the page passes them, so the arrows page can keep the next agents a surprise.
 */
import { type JSX, useId } from "react";
import { daysUntil, formatDay } from "@/lib/format";

/** "Thu 4 Feb 2027". */
function dayWithYear(isoDate: string): string {
  return `${formatDay(isoDate)} ${isoDate.slice(0, 4)}`;
}

/** When the agent opens, in plain words; without `daysLeft` (today not known yet) it names the day. */
function openLine(unlocksOn: string, daysLeft: number | null): string {
  if (daysLeft === 0) return "Opens today";
  if (daysLeft !== null && daysLeft < 0) return `Open since ${dayWithYear(unlocksOn)}`;
  return `Opens ${dayWithYear(unlocksOn)}`;
}

export interface LockedAgentCardProps {
  /** "08": shown as "Agent 8". */
  number: string;
  /** The agent's name, once it may be told. */
  name?: string;
  /** One line on what it will do, once it may be told. */
  promise?: string;
  /** ISO date it opens. */
  unlocksOn: string;
  /** Today; without it the card names the day but cannot say "today". */
  today?: Date;
}

export function LockedAgentCard(props: LockedAgentCardProps): JSX.Element {
  const titleId = useId();
  const nameId = useId();
  const daysLeft = props.today ? daysUntil(props.unlocksOn, props.today) : null;
  const isLocked = daysLeft === null || daysLeft > 0;
  const label = `Agent ${Number.parseInt(props.number, 10)}`;

  return (
    <article
      aria-labelledby={props.name ? `${titleId} ${nameId}` : titleId}
      className="flex items-center gap-6 rounded-[18px] border border-line bg-card p-6 shadow-card sm:p-[2.125rem]"
    >
      <span className="grid size-[4.5rem] flex-none place-items-center rounded-full border-2 border-coral">
        {isLocked ? (
          <svg
            role="img"
            aria-label="Locked"
            viewBox="0 0 24 24"
            className="size-7 fill-none stroke-coral stroke-2 [stroke-linejoin:round]"
          >
            <rect x="5" y="11" width="14" height="9" rx="2" />
            <path d="M8 11V8a4 4 0 0 1 8 0v3" />
          </svg>
        ) : (
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="size-7 fill-none stroke-coral stroke-2 [stroke-linejoin:round]"
          >
            <rect x="5" y="11" width="14" height="9" rx="2" />
            <path d="M8 11V8a4 4 0 0 1 7.5-2" />
          </svg>
        )}
      </span>
      <div className="min-w-0">
        <h2
          id={titleId}
          className="font-heading text-[1.625rem] leading-tight font-semibold text-ink sm:text-[1.875rem]"
        >
          {label}
        </h2>
        {props.name ? (
          <p id={nameId} className="font-heading text-[1.1875rem] text-graphite">
            {props.name}
          </p>
        ) : null}
        {props.promise ? <p className="mt-1 text-base text-muted">{props.promise}</p> : null}
        <p className="mt-1 text-sm text-muted">{openLine(props.unlocksOn, daysLeft)}</p>
      </div>
    </article>
  );
}
