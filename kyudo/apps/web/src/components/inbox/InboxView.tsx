"use client";

// Owner: M01 Shiv
/**
 * The inbox as on the board: today's date, the title and how many drafts wait; tabs for waiting
 * and sent; one ruled row per draft (its kind in a small ink tile, the serif title, who wrote it,
 * how many sources, the line taken out in wine, and Review); the decided runs in the margin.
 */
import Link from "next/link";
import { type JSX, useState, useSyncExternalStore } from "react";
import { type DraftKind, type InboxEntry, inboxEntries, waitingLine } from "@/components/inbox/inboxModel";
import { agendaTitle } from "@/components/run/RunNotebook";
import { FilterTabs } from "@/components/shell/FilterTabs";
import { MarginNote, MarginNotes, PageFrame } from "@/components/shell/PageFrame";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import type { RunSummary } from "@/lib/contracts";
import { berlinDate, formatDay, formatDayTime } from "@/lib/format";
import { useInbox } from "@/lib/hooks/useInbox";
import { usePeople } from "@/lib/hooks/usePeople";

type Tab = "waiting" | "sent";

const never = () => () => undefined;

/** Today in Berlin ("Sat 12 Dec"), read only in the browser so the page can be prerendered. */
function useToday(): string {
  return useSyncExternalStore(
    never,
    () => formatDay(berlinDate(new Date())),
    () => " ",
  );
}

/** The board's three line icons: the agenda's lines, an envelope, an issue's circle. */
const ICONS: Record<DraftKind | "sent", JSX.Element> = {
  agenda: <path d="M5 5h10M5 10h10M5 15h6" />,
  mail: (
    <>
      <rect x="3" y="5" width="14" height="10" rx="2" />
      <path d="m3.5 6 6.5 5 6.5-5" />
    </>
  ),
  issue: (
    <>
      <circle cx="10" cy="10" r="6.5" />
      <path d="M10 7v3.5M10 13h0" />
    </>
  ),
  sent: <path d="m4.5 10.5 3.5 3.5 7.5-8" />,
};

export function InboxView(): JSX.Element {
  const { state, retry } = useInbox();
  const { people } = usePeople();
  const [tab, setTab] = useState<Tab>("waiting");
  const today = useToday();

  const entries =
    state.kind === "ready"
      ? state.waiting.flatMap(({ run, draft, plan }) => inboxEntries(run, draft, people, agendaTitle(plan)))
      : [];
  const decided = state.kind === "ready" ? state.decided : [];

  const margin =
    state.kind !== "ready" ? null : decided.length === 0 ? (
      <p className="mt-4 text-[0.84375rem] text-muted">Nothing decided yet.</p>
    ) : (
      <MarginNotes>
        {decided.slice(0, 4).map((run) => (
          <MarginNote key={run.id} day={formatDayTime(run.created_at).split(",")[0]} title={run.goal}>
            Decided by you
          </MarginNote>
        ))}
      </MarginNotes>
    );

  return (
    <PageFrame
      meta={today}
      title="Inbox"
      status={state.kind === "ready" ? waitingLine(entries.length) : " "}
      marginTitle="Decided recently"
      margin={margin}
    >
      {state.kind === "loading" ? (
        <div className="mt-8">
          <LoadingState label="Loading the inbox" />
        </div>
      ) : state.kind === "error" ? (
        <div className="mt-8">
          <ErrorState message={state.message} onRetry={retry} />
        </div>
      ) : (
        <>
          <FilterTabs
            label="Show drafts"
            tabs={[
              { key: "waiting", label: `Waiting (${entries.length})` },
              { key: "sent", label: `Sent (${decided.length})` },
            ]}
            value={tab}
            onChange={setTab}
          />
          {tab === "waiting" ? <WaitingList entries={entries} /> : <SentList runs={decided} />}
        </>
      )}
    </PageFrame>
  );
}

function WaitingList({ entries }: { entries: InboxEntry[] }): JSX.Element {
  if (entries.length === 0) {
    return (
      <div className="mt-8">
        <EmptyState title="Nothing waits for you" action={{ href: "/goal", label: "Set a goal" }}>
          When a run is done, its drafts wait here until you approve them.
        </EmptyState>
      </div>
    );
  }
  return (
    <ul aria-label="Drafts waiting for you">
      {entries.map((entry) => (
        <Row
          key={`${entry.href}-${entry.id}`}
          icon={entry.kind}
          title={entry.title}
          sub={entry.sub}
          href={entry.href}
          action="Review"
          counts={
            <>
              <span>{entry.sources}</span>
              {entry.removed ? <span className="text-no-source">{entry.removed}</span> : null}
            </>
          }
        />
      ))}
    </ul>
  );
}

function SentList({ runs }: { runs: RunSummary[] }): JSX.Element {
  if (runs.length === 0) {
    return <p className="ky-aside border-b border-line py-6 text-[1.0625rem] text-muted">Nothing sent yet.</p>;
  }
  return (
    <ul aria-label="Sent">
      {runs.map((run) => (
        <Row
          key={run.id}
          icon="sent"
          title={run.goal}
          sub={`Decided by you, ${formatDayTime(run.created_at).replace(", ", " at ")}`}
          href={`/run/${run.id}`}
          action="Open"
          counts={null}
        />
      ))}
    </ul>
  );
}

/** One ruled row; the whole row opens the draft, the button says so. */
function Row(props: {
  icon: DraftKind | "sent";
  title: string;
  sub: string;
  href: string;
  action: string;
  counts: JSX.Element | null;
}): JSX.Element {
  return (
    <li className="relative grid grid-cols-[2.5rem_minmax(0,1fr)] items-start gap-x-[1.125rem] gap-y-3 border-b border-line py-[1.125rem] transition-[background-color,box-shadow] hover:bg-tint hover:shadow-[-1.25rem_0_0_var(--color-tint),1.25rem_0_0_var(--color-tint)] sm:grid-cols-[2.5rem_minmax(0,1fr)_auto_auto] sm:items-center">
      <span aria-hidden="true" className="grid size-10 place-items-center rounded-[10px] bg-tint text-ink">
        <svg
          viewBox="0 0 20 20"
          className="size-5 fill-none stroke-current [stroke-width:1.6] [stroke-linecap:round] [stroke-linejoin:round]"
        >
          {ICONS[props.icon]}
        </svg>
      </span>
      <div className="min-w-0">
        <p className="font-heading text-[1.3125rem] leading-[1.3] text-graphite">{props.title}</p>
        <p className="text-[0.84375rem] text-muted">{props.sub}</p>
      </div>
      <div className="col-start-2 flex items-center justify-between gap-4 sm:contents">
        <div className="flex flex-col text-[0.8125rem] text-muted sm:items-end">{props.counts}</div>
        <Link
          href={props.href}
          aria-label={`${props.action}: ${props.title}`}
          className="press rounded-[9px] border border-line bg-card px-3.5 py-2 text-sm font-medium whitespace-nowrap text-ink after:absolute after:inset-0 hover:border-line-strong focus-visible:outline-none focus-visible:after:rounded-sm focus-visible:after:ring-2 focus-visible:after:ring-ink"
        >
          {props.action}
        </Link>
      </div>
    </li>
  );
}
