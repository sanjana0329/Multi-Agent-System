// Owner: M01 Shiv
/**
 * The notebook page used by Runs, Inbox and New goal: a small date line, the serif title and an
 * italic status on the left column, and a margin on the right, set off by a thin ink rule, for
 * notes about the page ("Approved this week", "This month", "Recent runs").
 */
import type { JSX, ReactNode } from "react";

export interface PageFrameProps {
  /** The small line above the title, e.g. "Mon 14 Dec". */
  meta?: ReactNode;
  title: string;
  /** The italic line under the title. */
  status?: ReactNode;
  /** The margin's heading, e.g. "This month". */
  marginTitle: string;
  margin: ReactNode;
  children: ReactNode;
}

/** The serif page title: 42 px, as on the board. */
export const PAGE_TITLE = "ky-display text-[2.375rem] leading-[1.12] tracking-[-0.012em] text-ink sm:text-[2.625rem]";
/** The italic serif line under a title. */
export const PAGE_STATUS = "ky-aside mt-1.5 min-h-6 text-[1.0625rem] leading-[1.4] text-muted";

export function PageFrame({ meta, title, status, marginTitle, margin, children }: PageFrameProps): JSX.Element {
  return (
    <main className="grid w-full flex-1 grid-cols-1 gap-x-14 px-5 pt-[2.125rem] pb-16 sm:px-10 lg:grid-cols-[minmax(0,53.75rem)_minmax(15rem,1fr)] lg:pr-10 lg:pl-[7.5rem]">
      <div className="min-w-0">
        {meta ? <p className="text-sm text-muted">{meta}</p> : null}
        <h1 className={`${PAGE_TITLE} mt-1`}>{title}</h1>
        {status ? <p className={PAGE_STATUS}>{status}</p> : null}
        {children}
      </div>
      <aside
        aria-label={marginTitle}
        className="mt-12 border-t border-line pt-6 lg:mt-0 lg:border-t-0 lg:border-l lg:border-ink/25 lg:pt-3 lg:pr-7 lg:pl-8"
      >
        <p className="ky-aside text-[1.0625rem] text-muted">{marginTitle}</p>
        {margin}
      </aside>
    </main>
  );
}

/** One note in the margin: an optional day, a title and a quiet line under it. */
export function MarginNote(props: { day?: string; title: ReactNode; children?: ReactNode }): JSX.Element {
  return (
    <li className="text-[0.84375rem] leading-[1.38] text-muted">
      {props.day ? <span className="block text-[0.8125rem]">{props.day}</span> : null}
      <span className="block text-[0.90625rem] font-medium text-graphite">{props.title}</span>
      {props.children}
    </li>
  );
}

/** The list the margin notes stand in. */
export function MarginNotes(props: { children: ReactNode }): JSX.Element {
  return <ul className="mt-[1.125rem] grid gap-5">{props.children}</ul>;
}
