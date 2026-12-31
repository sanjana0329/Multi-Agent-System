"use client";

// Owner: M01 Shiv
/**
 * Replays how the shared memory grew: the facts appear in the order the agents found them, over
 * six seconds, with a mark on the track for each one. The slider also lets you stop at any moment.
 * For someone who prefers less motion "Replay" jumps straight to the end.
 */
import { type JSX, useEffect, useRef, useState } from "react";
import { formatTime } from "@/lib/format";

export interface MemoryReplayProps {
  /** First and last moment a fact was found. */
  window: { start: string; end: string };
  /** When each fact was found, for the marks on the track. */
  marks: string[];
  /** The moment shown; null shows everything. */
  moment: string | null;
  onMoment: (moment: string | null) => void;
}

const REPLAY_MS = 6000;
const STEPS = 1000;

const reducedMotion = (): boolean =>
  typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function MemoryReplay({ window: span, marks, moment, onMoment }: MemoryReplayProps): JSX.Element {
  const start = Date.parse(span.start);
  const length = Date.parse(span.end) - start;
  const [playing, setPlaying] = useState(false);
  const frame = useRef(0);
  const at = (step: number) => new Date(start + (length * step) / STEPS).toISOString();
  const position = moment === null ? STEPS : Math.round(((Date.parse(moment) - start) / length) * STEPS);

  useEffect(() => {
    if (!playing) return;
    const began = performance.now();
    const tick = (now: number) => {
      const step = Math.min(STEPS, ((now - began) / REPLAY_MS) * STEPS);
      if (step >= STEPS) {
        onMoment(null);
        setPlaying(false);
        return;
      }
      onMoment(at(step));
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame.current);
    // Only starting or stopping the replay restarts the loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  function toggle(): void {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (reducedMotion()) {
      onMoment(null);
      return;
    }
    onMoment(span.start);
    setPlaying(true);
  }

  return (
    <div className="flex min-h-[3.875rem] shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-t border-line px-5 py-2.5 text-sm text-muted sm:px-10">
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? "Stop the replay" : "Replay how the memory grew"}
        className="press grid size-11 shrink-0 place-items-center rounded-full bg-ink text-on-ink"
      >
        <svg aria-hidden="true" viewBox="0 0 12 12" className="size-3 fill-current">
          {playing ? <path d="M2 1h3v10H2zM7 1h3v10H7z" /> : <path d="M3 1.2v9.6L10.5 6z" />}
        </svg>
      </button>
      <span aria-hidden="true">Replay how the memory grew</span>
      <time dateTime={span.start} className="tabular-nums">
        {formatTime(span.start, true)}
      </time>
      <div className="relative min-w-40 flex-1">
        <svg
          aria-hidden="true"
          viewBox="0 0 1000 14"
          preserveAspectRatio="none"
          className="absolute inset-x-0 top-0 h-3.5 w-full"
        >
          {marks.map((mark) => (
            <rect
              key={mark}
              x={((Date.parse(mark) - start) / length) * 1000 - 1}
              y="0"
              width="2"
              height="14"
              className="fill-ink/60"
            />
          ))}
        </svg>
        <input
          type="range"
          min={0}
          max={STEPS}
          value={position}
          aria-label="Moment in the run"
          aria-valuetext={formatTime(at(position), true)}
          onChange={(event) => {
            setPlaying(false);
            const step = Number(event.target.value);
            onMoment(step >= STEPS ? null : at(step));
          }}
          className="relative h-3.5 w-full cursor-pointer accent-ink"
        />
      </div>
      <time dateTime={span.end} className="tabular-nums">
        {formatTime(span.end, true)}
      </time>
    </div>
  );
}
