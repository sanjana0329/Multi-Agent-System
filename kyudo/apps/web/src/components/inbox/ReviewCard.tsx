"use client";
// Owner: M06 Savita · Phase 3 (shared by the e-mail and GitLab issue cards: M01 Shiv)
/**
 * One proposal to review, set like a page of the research notebook: the line it goes to, the
 * serif title, the text with its footnotes, then approve, edit first, or reject.
 * A decision only marks the draft; nothing leaves Kyudo until the whole review is confirmed.
 */
import { type JSX, type ReactNode, useId, useState } from "react";
import type { Decision, DecisionKind } from "@/lib/contracts";

/** The board's ink button. */
export const BUTTON =
  "press inline-flex min-h-12 items-center justify-center rounded-[10px] bg-ink px-[1.375rem] text-base font-medium whitespace-nowrap text-on-ink transition-[transform,opacity] disabled:cursor-not-allowed disabled:opacity-40";
/** The board's quiet second button: ink words, no box. */
export const BUTTON_QUIET =
  "press inline-flex min-h-12 items-center px-2 text-base font-medium text-ink underline-offset-4 hover:underline";
/** Destructive and undo actions stay quieter still: grey words, underlined on hover. */
const QUIET = "press min-h-11 px-2 text-base text-muted underline-offset-4 hover:text-ink hover:underline";

export interface ReviewCardProps {
  /** Item id in the draft, e.g. "e2" or "i1". */
  id: string;
  /** The small line above the title, e.g. "To Anna Müller". */
  eyebrow: string;
  /** Subject or issue title; also names the draft for screen readers. */
  title: string;
  /** The text that is sent or created, and that an edit changes. */
  text: string;
  /** Label of the edit box, e.g. "E-mail text". */
  textLabel: string;
  /** How the text reads while not editing (defaults to the text itself). */
  renderText?: (text: string) => ReactNode;
  /** Footnote numbers of the sources behind the text. */
  footnotes?: string[];
  /** What the draft says once rejected, e.g. "Rejected · will not be sent". */
  rejectedWords: string;
  onDecide: (decision: Decision) => void;
}

export function ReviewCard(props: ReviewCardProps): JSX.Element {
  const { id, onDecide } = props;
  const titleId = useId();
  const textId = useId();
  const [text, setText] = useState(props.text);
  const [editing, setEditing] = useState(false);
  const [decision, setDecision] = useState<DecisionKind | null>(null);
  const decidedWords: Record<DecisionKind, string> = {
    approve: "Approved",
    edit: "Approved with your edit",
    reject: props.rejectedWords,
  };

  /**
   * Approves the text as it is shown, or rejects it. If the text was edited earlier,
   * approving keeps the edited text: what you see is what leaves Kyudo.
   */
  function decide(choice: "approve" | "reject"): void {
    if (choice === "approve" && text !== props.text) {
      setDecision("edit");
      onDecide({ id, decision: "edit", text });
      return;
    }
    setDecision(choice);
    onDecide({ id, decision: choice });
  }

  /** Leaves edit mode and throws the changes away; nothing is decided. */
  function cancelEdit(): void {
    setText(props.text);
    setEditing(false);
  }

  /** Saves the edited text as the version to approve. */
  function saveEdit(): void {
    setEditing(false);
    setDecision("edit");
    onDecide({ id, decision: "edit", text });
  }

  return (
    <article aria-labelledby={titleId}>
      <p className="mt-4 text-sm text-muted">{props.eyebrow}</p>
      <h2 id={titleId} className="mt-1 font-heading text-[1.75rem] leading-[1.2] font-semibold text-ink">
        {props.title}
      </h2>

      {editing ? (
        <>
          <label htmlFor={textId} className="sr-only">
            {props.textLabel}
          </label>
          <textarea
            id={textId}
            value={text}
            rows={9}
            onChange={(event) => setText(event.target.value)}
            className="mt-5 w-full rounded-[10px] border border-line bg-card p-4 font-heading text-[1.1875rem] leading-[1.55] text-graphite focus-visible:border-ink focus-visible:outline-none"
          />
        </>
      ) : (
        <div className="mt-5 border-t border-line pt-5">
          <p
            className={`max-w-[64ch] font-heading text-[1.1875rem] leading-[1.6] break-words whitespace-pre-line ${
              decision === "reject" ? "text-muted line-through decoration-no-source decoration-2" : "text-graphite"
            }`}
          >
            {props.renderText ? props.renderText(text) : text}
          </p>
        </div>
      )}

      <div className="mt-8 flex flex-wrap items-center gap-x-3.5 gap-y-2 border-t border-line pt-5">
        {decision ? (
          <>
            <p className="flex items-center gap-2 text-base text-graphite">
              <svg
                aria-hidden="true"
                viewBox="0 0 16 16"
                className={`size-4 fill-none stroke-[1.6] ${decision === "reject" ? "stroke-no-source" : "stroke-ink"}`}
              >
                {decision === "reject" ? <path d="m4.5 4.5 7 7m0-7-7 7" /> : <path d="m3.5 8.5 3 3 6-7" />}
              </svg>
              {decidedWords[decision]}
            </p>
            <button type="button" className={QUIET} onClick={() => setDecision(null)}>
              Change decision
            </button>
          </>
        ) : editing ? (
          <>
            <button type="button" className={BUTTON} onClick={saveEdit}>
              Save and approve
            </button>
            <button type="button" className={QUIET} onClick={cancelEdit}>
              Cancel edit
            </button>
          </>
        ) : (
          <>
            <button type="button" className={BUTTON} onClick={() => decide("approve")}>
              Approve
            </button>
            <button type="button" className={BUTTON_QUIET} onClick={() => setEditing(true)}>
              Edit first
            </button>
            <button type="button" className={QUIET} onClick={() => decide("reject")}>
              Reject
            </button>
            <span className="text-sm text-muted sm:ml-2">Nothing is sent until you approve.</span>
          </>
        )}
      </div>
    </article>
  );
}
