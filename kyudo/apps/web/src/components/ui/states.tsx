/**
 * The three shared screen states: nothing here yet, still loading, something went wrong.
 * Every screen uses these instead of drawing its own.
 */
import Link from "next/link";
import type { JSX, ReactNode } from "react";

export interface EmptyStateProps {
  /** What is missing, in one short sentence. */
  title: string;
  /** Optional extra line: why it is empty or what happens next. */
  children?: ReactNode;
  /** Optional next step as a link. */
  action?: { href: string; label: string };
}

/** Nothing to show yet, plus the next step. */
export function EmptyState({ title, children, action }: EmptyStateProps): JSX.Element {
  return (
    <div className="rounded-md border border-dashed border-line p-6">
      <p className="text-base font-medium text-ink">{title}</p>
      {children ? <p className="mt-1 text-base text-muted">{children}</p> : null}
      {action ? (
        <Link href={action.href} className="link-draw mt-2 inline-flex min-h-11 items-center text-base text-ink">
          {action.label}
        </Link>
      ) : null}
    </div>
  );
}

export interface LoadingStateProps {
  /** What is loading, read out by screen readers, e.g. "Loading runs". */
  label: string;
  /** Number of placeholder rows (default 3). */
  rows?: number;
}

/** Quiet placeholder rows while data loads. */
export function LoadingState({ label, rows = 3 }: LoadingStateProps): JSX.Element {
  return (
    <div role="status" className="space-y-3">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, row) => (
        <div
          key={row}
          aria-hidden
          className="h-[4.5rem] animate-pulse rounded-md border border-line bg-card motion-reduce:animate-none"
        />
      ))}
    </div>
  );
}

export interface ErrorStateProps {
  /** What went wrong, in plain words. */
  message: string;
  /** Shows a "Try again" button when given. */
  onRetry?: () => void;
}

/** Something went wrong, said plainly, with a retry when it makes sense. */
export function ErrorState({ message, onRetry }: ErrorStateProps): JSX.Element {
  return (
    <div role="alert" className="rounded-md border border-line bg-card p-5">
      <p className="text-base text-ink">{message}</p>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="press mt-3 min-h-11 rounded-sm bg-ink px-4 text-base text-canvas transition-opacity hover:opacity-90"
        >
          Try again
        </button>
      ) : null}
    </div>
  );
}
