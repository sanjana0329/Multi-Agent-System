"use client";

// Owner: M06 Savita · Phase 3 (moved out of the draft page and restyled: M01 Shiv)
/**
 * The last check before anything leaves Kyudo, and what happened afterwards, exactly as the
 * server confirmed it. Both name drafts by their subject or title, never by id.
 */
import { type JSX, useEffect, useId, useRef } from "react";
import { BUTTON, BUTTON_QUIET } from "@/components/inbox/ReviewCard";
import type { Decision, DecisionResult, Draft } from "@/lib/contracts";

/** "1 e-mail" or "2 e-mails". */
function emails(count: number): string {
  return `${count} ${count === 1 ? "e-mail" : "e-mails"}`;
}

/** "1 GitLab issue" or "2 GitLab issues". */
function issues(count: number): string {
  return `${count} GitLab ${count === 1 ? "issue" : "issues"}`;
}

/** "3 e-mails and 2 GitLab issues"; issues are left out when there are none. */
export function itemsWords(emailCount: number, issueCount: number): string {
  if (issueCount === 0) return emails(emailCount);
  return emailCount === 0 ? issues(issueCount) : `${emails(emailCount)} and ${issues(issueCount)}`;
}

/** What confirming does: "Send 2 e-mails and create 1 GitLab issue", "Create 1 GitLab issue". */
function actionWords(emailCount: number, issueCount: number): string {
  if (issueCount === 0) return `Send ${emails(emailCount)}`;
  if (emailCount === 0) return `Create ${issues(issueCount)}`;
  return `Send ${emails(emailCount)} and create ${issues(issueCount)}`;
}

/** The subject or issue title of one item, so people read titles instead of ids. */
function titleOf(draft: Draft, id: string): string {
  return (
    draft.emails.find((mail) => mail.id === id)?.subject ?? draft.issues.find((issue) => issue.id === id)?.title ?? id
  );
}

/** How many of these decisions are e-mails, and how many are GitLab issues. */
function countKinds(draft: Draft, ids: string[]): { emailCount: number; issueCount: number } {
  const issueIds = new Set(draft.issues.map((issue) => issue.id));
  const issueCount = ids.filter((id) => issueIds.has(id)).length;
  return { emailCount: ids.length - issueCount, issueCount };
}

export interface ConfirmDialogProps {
  draft: Draft;
  decisions: Decision[];
  onCancel: () => void;
  onConfirm: () => void;
}

/** The one last check before anything leaves Kyudo. Focus starts on the safe choice. */
export function ConfirmDialog(props: ConfirmDialogProps): JSX.Element {
  const headingId = useId();
  const backRef = useRef<HTMLButtonElement>(null);
  const sendRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef(props.onCancel);
  useEffect(() => {
    cancelRef.current = props.onCancel;
  });
  const title = (id: string) => titleOf(props.draft, id);
  const toSend = props.decisions.filter((d) => d.decision !== "reject");
  const notSent = props.decisions.filter((d) => d.decision === "reject");
  const { emailCount, issueCount } = countKinds(
    props.draft,
    toSend.map((d) => d.id),
  );
  const action = actionWords(emailCount, issueCount);

  // Runs once while the dialog is open: focus on "Go back", Tab loops between the two buttons,
  // Escape goes back, and on close focus returns to the button that opened the dialog.
  useEffect(() => {
    const trigger = document.activeElement;
    backRef.current?.focus();
    function handleKey(event: KeyboardEvent): void {
      if (event.key === "Escape") cancelRef.current();
      if (event.key !== "Tab") return;
      event.preventDefault();
      const next = document.activeElement === backRef.current ? sendRef.current : backRef.current;
      next?.focus();
    }
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("keydown", handleKey);
      if (trigger instanceof HTMLElement) trigger.focus();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div aria-hidden onClick={props.onCancel} className="absolute inset-0 bg-ink/40" />
      <section
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={headingId}
        className="relative w-full max-w-lg rounded-t-xl border border-line bg-card p-6 shadow-card sm:rounded-xl sm:p-8"
      >
        <h2 id={headingId} className="font-heading text-[1.625rem] leading-[1.2] font-semibold text-ink">
          {action}?
        </h2>
        <ol className="mt-4 border-t border-line">
          {toSend.map((d) => (
            <li key={d.id} className="border-b border-line py-2.5 font-heading text-[1.0625rem] text-graphite">
              {title(d.id)}
            </li>
          ))}
        </ol>
        {notSent.length > 0 ? (
          <p className="mt-4 text-base text-muted">Rejected: {notSent.map((d) => title(d.id)).join(", ")}</p>
        ) : null}
        <div className="mt-7 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end">
          <button ref={backRef} type="button" className={BUTTON_QUIET} onClick={props.onCancel}>
            Go back
          </button>
          <button ref={sendRef} type="button" className={BUTTON} onClick={props.onConfirm}>
            {action}
          </button>
        </div>
      </section>
    </div>
  );
}

export interface SentProps {
  draft: Draft;
  result: DecisionResult;
}

/** What happened, exactly as the server confirmed it. */
export function Sent(props: SentProps): JSX.Element {
  const title = (id: string) => titleOf(props.draft, id);
  const reviewable = new Set([...props.draft.emails, ...props.draft.issues].map((item) => item.id));
  const approved = props.result.approved.filter((id) => reviewable.has(id));
  const { emailCount, issueCount } = countKinds(props.draft, approved);
  return (
    <section role="status" aria-labelledby="sent-heading" className="max-w-[53.75rem]">
      <h2
        id="sent-heading"
        className="flex items-center gap-3 font-heading text-[1.75rem] leading-[1.2] font-semibold text-ink"
      >
        <svg aria-hidden viewBox="0 0 16 16" className="size-7 shrink-0 fill-none stroke-ink stroke-[1.4]">
          <circle cx="8" cy="8" r="6.25" />
          <path d="M5.4 8.3l1.8 1.8 3.4-3.8" />
        </svg>
        Done. {itemsWords(emailCount, issueCount)} approved.
      </h2>
      <p className="ky-aside mt-1.5 text-[1.0625rem] text-muted">Only what you approved left Kyudo.</p>
      <SubjectList label="Approved" ids={approved} subject={title} />
      {props.result.rejected.length > 0 ? (
        <SubjectList label="Rejected · nothing leaves Kyudo" ids={props.result.rejected} subject={title} />
      ) : null}
    </section>
  );
}

/** A labelled, ruled list of e-mail subjects and issue titles. */
function SubjectList(props: { label: string; ids: string[]; subject: (id: string) => string }): JSX.Element {
  const labelId = useId();
  return (
    <div className="mt-8">
      <p id={labelId} className="ky-aside text-[1.0625rem] text-muted">
        {props.label}
      </p>
      <ul aria-labelledby={labelId} className="mt-2 border-t border-line">
        {props.ids.map((id) => (
          <li key={id} className="border-b border-line py-3 font-heading text-[1.1875rem] text-graphite">
            {props.subject(id)}
          </li>
        ))}
      </ul>
    </div>
  );
}
