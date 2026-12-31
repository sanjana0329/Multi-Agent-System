// Owner: M04 Khushi · Phase 1
/**
 * Status badge: the Evidence Checker's result for one fact, as an icon plus a word.
 * Colour is a second signal only; the word and the icon shape carry the meaning.
 */
import type { JSX, ReactNode } from "react";
import type { Provenance } from "@/lib/contracts";

type Verification = Provenance["verification"];

interface StatusLook {
  /** The word people read. */
  word: string;
  /** Text, icon and fill colours from the tokens. */
  tone: string;
  /** Inner strokes of the 16 × 16 icon; each state has its own shape. */
  icon: ReactNode;
}

const LOOKS: Record<Verification, StatusLook> = {
  verified: {
    word: "Verified",
    tone: "bg-verified-tint text-verified",
    icon: (
      <>
        <circle cx="8" cy="8" r="6.25" />
        <path d="M5.4 8.3l1.8 1.8 3.4-3.8" />
      </>
    ),
  },
  not_checked: {
    word: "Not checked",
    tone: "bg-not-checked-tint text-not-checked",
    icon: <circle cx="8" cy="8" r="6.25" strokeDasharray="2.4 2.2" />,
  },
  no_source: {
    word: "No source",
    tone: "bg-no-source-tint text-no-source",
    icon: (
      <>
        <circle cx="8" cy="8" r="6.25" />
        <path d="M3.6 12.4l8.8-8.8" />
      </>
    ),
  },
  suspicious: {
    word: "Suspicious",
    tone: "bg-suspicious-tint text-suspicious",
    icon: (
      <>
        <path d="M8 2.2l6.3 11.1H1.7z" />
        <path d="M8 6.4v3.2M8 11.4v.1" />
      </>
    ),
  },
};

const SIZES = {
  sm: { box: "h-6 gap-1 px-1.5 text-sm", icon: "size-3.5" },
  md: { box: "h-8 gap-1.5 px-2.5 text-base", icon: "size-4" },
} as const;

export function StatusBadge(props: { status: Verification; size?: "sm" | "md" }): JSX.Element {
  const look = LOOKS[props.status];
  const size = SIZES[props.size ?? "md"];
  return (
    <span
      className={`inline-flex w-fit shrink-0 items-center rounded-badge leading-none font-medium whitespace-nowrap ${look.tone} ${size.box}`}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={size.icon}
      >
        {look.icon}
      </svg>
      {look.word}
    </span>
  );
}
