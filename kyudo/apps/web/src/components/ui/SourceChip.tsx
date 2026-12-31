// Owner: M04 Khushi · Phase 1
/**
 * Source chip: where a fact came from. Icon and name of the source type, a short label,
 * and a link that opens the original in a new tab (without access back to Kyudo).
 */
import type { JSX, ReactNode } from "react";

type SourceKind = "gitlab" | "arxiv" | "dblp" | "calendar" | "file";

interface SourceLook {
  /** Source type as people say it. */
  name: string;
  /** Inner strokes of the 16 × 16 icon; a plain line drawing, not a brand logo. */
  icon: ReactNode;
}

const SOURCES: Record<SourceKind, SourceLook> = {
  gitlab: {
    name: "GitLab",
    icon: (
      <>
        <circle cx="4.5" cy="3.5" r="1.5" />
        <circle cx="4.5" cy="12.5" r="1.5" />
        <circle cx="11.5" cy="5.5" r="1.5" />
        <path d="M4.5 5v6M11.5 7c0 2.5-3 2.5-7 4" />
      </>
    ),
  },
  arxiv: {
    name: "arXiv",
    icon: (
      <>
        <rect x="3" y="1.75" width="10" height="12.5" rx="1" />
        <path d="M5.5 5h5M5.5 7.5h5M5.5 10h3" />
      </>
    ),
  },
  dblp: {
    name: "DBLP",
    icon: (
      <>
        <path d="M2 3.5c2-.8 4-.8 6 .6v9.4c-2-1.4-4-1.4-6-.6z" />
        <path d="M14 3.5c-2-.8-4-.8-6 .6v9.4c2-1.4 4-1.4 6-.6z" />
      </>
    ),
  },
  calendar: {
    name: "Calendar",
    icon: (
      <>
        <rect x="2" y="3" width="12" height="11" rx="1" />
        <path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" />
      </>
    ),
  },
  file: {
    name: "File",
    icon: (
      <>
        <path d="M4 1.75h5l3.25 3.25v9.25H4z" />
        <path d="M9 1.75V5h3.25" />
      </>
    ),
  },
};

const STROKE = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

export function SourceChip(props: { href: string; label: string; kind: SourceKind }): JSX.Element {
  const source = SOURCES[props.kind];
  return (
    <a
      href={props.href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${props.label}, ${source.name} (opens in a new tab)`}
      title={props.label}
      className="group inline-flex h-8 max-w-full items-center gap-1.5 rounded-chip border border-line bg-card pr-2.5 pl-2 text-sm text-ink transition-colors duration-(--ky-motion-fast) ease-ky hover:border-line-strong"
    >
      <svg aria-hidden="true" viewBox="0 0 16 16" {...STROKE} className="size-4 shrink-0 text-muted">
        {source.icon}
      </svg>
      <span className="shrink-0 text-muted">{source.name}</span>
      <span aria-hidden="true" className="h-3.5 w-px shrink-0 bg-line" />
      <span className="truncate">{props.label}</span>
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        {...STROKE}
        className="size-3 shrink-0 text-faint transition-transform duration-(--ky-motion-fast) ease-ky group-hover:translate-x-px group-hover:-translate-y-px"
      >
        <path d="M5 11l6-6M6 5h5v5" />
      </svg>
    </a>
  );
}
