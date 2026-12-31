"use client";
// Owner: M07 Anisha · Phase 2 (the board's phone form: M01 Shiv)
/**
 * Audience form for the /qr page, as on the design board: one underlined serif line, the full-width
 * ink button and the places left beneath it. No personal data; shows the server's answer as-is and
 * closes itself once the board is full.
 */
import { type FormEvent, type JSX, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { BUTTON, BUTTON_QUIET } from "@/components/inbox/ReviewCard";

/** The most characters one item may have (the server checks the same). */
const MAX_LENGTH = 140;

/** Shown when the last place was just taken by this person. */
const LAST_PLACE = "Your item is on the board.";

/** What happened to the last item sent. */
type Outcome =
  | { kind: "added"; remaining: number }
  | { kind: "refused"; reason: string }
  | { kind: "failed" }
  | { kind: "closed"; message: string };

/** What the counter says: characters left, or how many are too many. */
function counterText(length: number): string {
  const over = length - MAX_LENGTH;
  if (over > 0) return over === 1 ? "1 character too many" : `${over} characters too many`;
  const left = -over;
  return left === 1 ? "1 character left" : `${left} characters left`;
}

/** From how many characters the counter shows, so a short topic stays one quiet line. */
const COUNTER_FROM = 100;

/** "1 place" or "3 places". */
function places(count: number): string {
  return count === 1 ? "1 place" : `${count} places`;
}

/** Turns the server's answer into what the person sees next. */
function outcomeFor(result: { accepted: boolean; reason: string | null; remaining: number }): Outcome {
  if (result.remaining <= 0) {
    return { kind: "closed", message: result.accepted ? LAST_PLACE : (result.reason ?? "No more items are taken.") };
  }
  if (result.accepted) return { kind: "added", remaining: result.remaining };
  return { kind: "refused", reason: result.reason ?? "This item was not added." };
}

export interface AudienceFormProps {
  /** Sends one topic; answers whether it was taken and how many places are left. */
  onSubmit: (text: string) => Promise<{ accepted: boolean; reason: string | null; remaining: number }>;
  /** Places left when the page opened; shown under the button and kept current after each answer. */
  remaining?: number;
}

export function AudienceForm(props: AudienceFormProps): JSX.Element {
  const fieldId = useId();
  const noticeId = useId();
  const counterId = useId();
  const [text, setText] = useState("");
  const [pending, setPending] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [left, setLeft] = useState(props.remaining);

  const length = text.trim().length;
  const tooLong = length > MAX_LENGTH;

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (length === 0 || tooLong || pending) return;
    setPending(true);
    try {
      const result = await props.onSubmit(text.trim());
      setOutcome(outcomeFor(result));
      setLeft(result.remaining);
      if (result.accepted) setText("");
    } catch {
      setOutcome({ kind: "failed" });
    } finally {
      setPending(false);
    }
  }

  if (outcome?.kind === "closed") {
    return (
      <ResultPanel title="The board is full" icon="closed">
        <p>{outcome.message}</p>
        <p className="text-muted">Watch the projector: the group goes through the items in a moment.</p>
      </ResultPanel>
    );
  }

  if (outcome?.kind === "added") {
    return (
      <ResultPanel title="Added to the agenda" icon="added">
        <p>Thanks. {places(outcome.remaining)} left for others on the board.</p>
        <button type="button" onClick={() => setOutcome(null)} className={`${BUTTON_QUIET} mt-4 -ml-1`}>
          Add another topic
        </button>
      </ResultPanel>
    );
  }

  const showCounter = length >= COUNTER_FROM;

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col">
      <label htmlFor={fieldId} className="sr-only">
        Your topic
      </label>
      <textarea
        id={fieldId}
        value={text}
        rows={2}
        enterKeyHint="send"
        autoComplete="off"
        placeholder="Room for the January workshop"
        aria-describedby={showCounter ? `${noticeId} ${counterId}` : noticeId}
        aria-invalid={tooLong || outcome?.kind === "refused"}
        onChange={(event) => setText(event.target.value)}
        className={`field-sizing-content min-h-[3.25rem] w-full resize-none border-0 border-b-2 bg-transparent px-0 pt-1 pb-2.5 font-heading text-[1.3125rem] leading-snug text-graphite caret-coral placeholder:text-faint focus:outline-none focus-visible:outline-none ${
          tooLong ? "border-no-source" : "border-ink"
        }`}
      />
      <div className="mt-2 flex items-start justify-between gap-4 text-sm">
        <p id={noticeId} className="text-muted">
          Describe a topic, not a person: no names or e-mails, please.
        </p>
        {showCounter ? (
          <p
            id={counterId}
            className={`shrink-0 tabular-nums ${tooLong ? "font-medium text-no-source" : "text-muted"}`}
          >
            {counterText(length)}
          </p>
        ) : null}
      </div>

      {outcome?.kind === "refused" ? <Message icon="refused">{outcome.reason}</Message> : null}
      {outcome?.kind === "failed" ? (
        <Message icon="refused">That did not go through. Check your connection and send it again.</Message>
      ) : null}

      <button
        type="submit"
        disabled={pending || tooLong || length === 0}
        aria-busy={pending}
        className={`${BUTTON} mt-6 w-full`}
      >
        {pending ? "Sending…" : "Add to the agenda"}
      </button>
      {left !== undefined && left > 0 ? (
        <p className="mt-4 text-center text-base text-muted tabular-nums">{places(left)} left</p>
      ) : null}
    </form>
  );
}

/** A refusal or failure under the field: icon plus words, announced at once. */
function Message(props: { icon: IconName; children: ReactNode }): JSX.Element {
  return (
    <p
      role="alert"
      className="mt-4 flex items-start gap-2 rounded-[10px] bg-no-source-tint p-3 text-base text-no-source"
    >
      <Icon name={props.icon} />
      <span>{props.children}</span>
    </p>
  );
}

/** The card that replaces the form once an item was added or the board is full. */
function ResultPanel(props: { title: string; icon: IconName; children: ReactNode }): JSX.Element {
  const heading = useRef<HTMLHeadingElement>(null);
  // The form was just swapped for this panel: move focus here so it is read out.
  useEffect(() => heading.current?.focus(), []);
  return (
    <section role="status" className="border-t border-line pt-6 text-base text-graphite">
      <h2
        ref={heading}
        tabIndex={-1}
        className="flex items-center gap-2 font-heading text-[1.75rem] font-semibold text-ink outline-none"
      >
        <Icon name={props.icon} />
        {props.title}
      </h2>
      <div className="mt-3 space-y-2">{props.children}</div>
    </section>
  );
}

type IconName = "shield" | "refused" | "added" | "closed";

/** Small line icons; the words next to them carry the meaning. */
function Icon(props: { name: IconName }): JSX.Element {
  const tone = { shield: "text-muted", refused: "text-no-source", added: "text-verified", closed: "text-coral" }[
    props.name
  ];
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`mt-[0.2em] size-[1.1em] shrink-0 ${tone}`}
    >
      {props.name === "shield" ? <path d="M8 1.8l5 1.9v4c0 3.1-2.1 5.3-5 6.5-2.9-1.2-5-3.4-5-6.5v-4z" /> : null}
      {props.name === "refused" ? (
        <>
          <circle cx="8" cy="8" r="6.25" />
          <path d="M8 4.8v3.6M8 11v.1" />
        </>
      ) : null}
      {props.name === "added" ? (
        <>
          <circle cx="8" cy="8" r="6.25" />
          <path d="M5.4 8.3l1.8 1.8 3.4-3.8" />
        </>
      ) : null}
      {props.name === "closed" ? (
        <>
          <rect x="3" y="7" width="10" height="7" rx="1" />
          <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
        </>
      ) : null}
    </svg>
  );
}
