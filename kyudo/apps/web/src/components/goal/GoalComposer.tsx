"use client";
// Owner: M06 Savita · Phase 1
/**
 * Goal composer: one goal, Enter starts the run, Shift+Enter adds a new line. As on the board the
 * goal is written large in serif on one ink rule with a coral caret, "Start the run" beside it,
 * and the example goals below as ruled lines.
 */
import { type FormEvent, type JSX, type KeyboardEvent, useId, useRef, useState } from "react";
import { ExampleGoals } from "@/components/goal/ExampleGoals";
import { BUTTON } from "@/components/inbox/ReviewCard";
import { ErrorState } from "@/components/ui/states";

const NOT_STARTED = "The run did not start. Please try again.";

/** Real goals of a research group; the first one is the full demo run. */
const EXAMPLE_GOALS = [
  "Review all open tasks and deadlines before the winter break",
  "Which new papers on provenance appeared this month?",
  "Prepare Thursday's group meeting",
];

export interface GoalComposerProps {
  /** Starts a run for the goal; rejects with a plain-language Error when it fails. */
  onSubmit: (goal: string) => Promise<void>;
  /** Locks the composer from outside, e.g. while the page is busy. */
  disabled?: boolean;
}

export function GoalComposer(props: GoalComposerProps): JSX.Element {
  const id = useId();
  const hintId = `${id}-hint`;
  const [goal, setGoal] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const locked = props.disabled === true || pending;

  /** Starts the run once. Stays locked after success (the page moves on); unlocks with a message on failure. */
  async function send(): Promise<void> {
    const text = goal.trim();
    if (!text || locked) return;
    setPending(true);
    setError(null);
    try {
      await props.onSubmit(text);
    } catch (failure: unknown) {
      setError(failure instanceof Error && failure.message ? failure.message : NOT_STARTED);
      setPending(false);
    }
  }

  function onFormSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    void send();
  }

  /** An example fills the box and puts the cursor at its end, ready for Enter or an edit. */
  function pickExample(example: string): void {
    if (locked) return;
    setGoal(example);
    const field = box.current;
    if (!field) return;
    field.focus();
    requestAnimationFrame(() => field.setSelectionRange(example.length, example.length));
  }

  /** Enter sends; Shift+Enter keeps the browser's new line. */
  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>): void {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void send();
  }

  return (
    <form onSubmit={onFormSubmit} aria-busy={pending}>
      <label htmlFor={id} className="sr-only">
        Your goal
      </label>
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:gap-[1.375rem]">
        <textarea
          id={id}
          ref={box}
          value={goal}
          disabled={locked}
          aria-describedby={hintId}
          onChange={(event) => setGoal(event.target.value)}
          onKeyDown={onKeyDown}
          rows={1}
          placeholder="Review all open tasks and deadlines before the winter break"
          className="block [field-sizing:content] max-h-[9rem] min-h-[3.25rem] w-full flex-1 resize-none border-0 border-b-2 border-ink bg-transparent px-0 pt-1.5 pb-2.5 font-heading text-[1.3125rem] leading-[1.3] text-graphite caret-coral placeholder:text-faint focus:outline-none focus-visible:border-coral disabled:opacity-60 sm:text-[1.75rem]"
        />
        <button type="submit" disabled={locked || goal.trim() === ""} className={BUTTON}>
          {pending ? "Starting…" : "Start the run"}
        </button>
      </div>
      <p id={hintId} className="mt-2.5 hidden text-sm text-muted sm:block">
        Enter starts the run. Shift+Enter adds a line.
      </p>
      {error ? (
        <div className="mt-4">
          <ErrorState message={error} onRetry={() => void send()} />
        </div>
      ) : null}
      <div className="mt-8">
        <ExampleGoals examples={EXAMPLE_GOALS} onPick={pickExample} />
      </div>
    </form>
  );
}
