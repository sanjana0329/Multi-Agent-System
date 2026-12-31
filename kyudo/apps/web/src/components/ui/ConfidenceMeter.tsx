// Owner: M04 Khushi · Phase 1
/**
 * Confidence meter: how sure we are about a fact (0..1), as a slim bar plus "92 %".
 * Screen readers hear one sentence, e.g. "Confidence 92 percent".
 */
import type { JSX } from "react";

/** 0..1 → whole percent 0..100; anything outside the range (or not a number) is clamped. */
function toPercent(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.round(Math.min(1, Math.max(0, value)) * 100);
}

export function ConfidenceMeter(props: { value: number; label?: string }): JSX.Element {
  const label = props.label ?? "Confidence";
  const percent = toPercent(props.value);
  return (
    <span
      role="meter"
      aria-label={`${label} ${percent} percent`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className="inline-flex items-center gap-2 text-sm"
    >
      <span className="text-muted">{label}</span>
      <svg aria-hidden="true" viewBox="0 0 100 4" preserveAspectRatio="none" className="h-1 w-16">
        <rect width="100" height="4" className="fill-line" />
        <rect width={percent} height="4" className="fill-ink" />
      </svg>
      <span className="min-w-[4.5ch] text-ink tabular-nums">{percent} %</span>
    </span>
  );
}
