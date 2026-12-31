"use client";

// Owner: M01 Shiv
/**
 * The draft as on the board: a notebook sheet with a margin. On top since when it waits, and one
 * tab per draft. The agenda reads as numbered ruled lines with footnotes; each footnote's source
 * sits in the margin beside its line, and the chosen line opens "Why is this here?" right there.
 * The line the Evidence Checker took out is struck through in wine, "No source" beside it. Each
 * e-mail and GitLab issue is approved, edited first or rejected on its own tab, and nothing is
 * sent until the person confirms all decisions once.
 */
import { type JSX, type KeyboardEvent, useId, useLayoutEffect, useRef, useState } from "react";
import { ConfirmDialog, Sent, itemsWords } from "@/components/inbox/DraftConfirm";
import { EmailDraftCard } from "@/components/inbox/EmailDraftCard";
import { IssueDraftCard } from "@/components/inbox/IssueDraftCard";
import { BUTTON } from "@/components/inbox/ReviewCard";
import { WhyCard } from "@/components/inbox/WhyCard";
import { type Footnote, footnotes, whyChain } from "@/components/inbox/draftModel";
import { type DraftTab, draftTabs } from "@/components/inbox/inboxModel";
import { agendaTitle } from "@/components/run/RunNotebook";
import { ErrorState } from "@/components/ui/states";
import { WhyPanel } from "@/components/why/WhyPanel";
import { ApiError, submitDecision } from "@/lib/api";
import type { Decision, DecisionResult, Draft, Plan, Provenance, RunSummary } from "@/lib/contracts";
import { formatDayTime } from "@/lib/format";
import { useDraftSources } from "@/lib/hooks/useDraftSources";
import { usePeople } from "@/lib/hooks/usePeople";
import { useWideScreen } from "@/lib/hooks/useWideScreen";

type Sending =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "error"; message: string }
  | { kind: "sent"; result: DecisionResult };

/** The writing column: the board's 120 px left edge for the line numbers. */
const MAIN = "px-5 sm:px-10 lg:pr-16 lg:pl-[7.5rem]";
/** The margin column, only beside the lines on a wide screen. */
const MARGIN = "relative hidden lg:block lg:pr-6 lg:pl-8";
const STATUS = "ky-aside mt-1.5 text-[1.0625rem] leading-[1.4] text-muted";

export interface DraftReviewProps {
  runId: string;
  draft: Draft;
  /** The run, for since when it waits and its goal; null when it could not be read. */
  run: RunSummary | null;
  plan: Plan | null;
  /** The tab to open first, e.g. "e2" from the inbox. */
  initialTab: string | null;
}

/** "Mon 14 Dec at 09:30". */
const at = (iso: string) => formatDayTime(iso).replace(", ", " at ");

export function DraftReview({ runId, draft, run, plan, initialTab }: DraftReviewProps): JSX.Element {
  const { people } = usePeople();
  const sources = useDraftSources(runId, draft);
  const tabs = draftTabs(draft, people);
  const [tab, setTab] = useState(() => tabs.find((t) => t.id === initialTab)?.id ?? tabs[0]?.id ?? "agenda");
  const [decisions, setDecisions] = useState<Map<string, Decision>>(new Map());
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState<Sending>({ kind: "idle" });
  const [why, setWhy] = useState<{ title: string; provenance: Provenance[] } | null>(null);
  const tabRefs = useRef(new Map<string, HTMLButtonElement>());
  const baseId = useId();

  /** Keeps the latest decision per e-mail or issue; changing your mind replaces it. */
  function decide(decision: Decision): void {
    setDecisions((current) => new Map(current).set(decision.id, decision));
  }

  const reviewable = [...draft.emails, ...draft.issues];
  const chosen = reviewable.flatMap((item) => decisions.get(item.id) ?? []);
  const allDecided = chosen.length === reviewable.length;
  const nextOpen = tabs.find((t) => t.kind !== "agenda" && !decisions.has(t.id)) ?? null;

  /** Sends the decisions once; on failure every decision stays so the person can try again. */
  function send(): void {
    setConfirming(false);
    setSending({ kind: "sending" });
    submitDecision(runId, chosen)
      .then((result) => setSending({ kind: "sent", result }))
      .catch((error: unknown) =>
        setSending({
          kind: "error",
          message: error instanceof ApiError ? error.message : "Your decisions were not sent. Please try again.",
        }),
      );
  }

  /** Arrow keys move between the tabs, as in any tab list. */
  function onTabKey(event: KeyboardEvent<HTMLButtonElement>, index: number): void {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    const target = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : step ? index + step : null;
    if (target === null) return;
    event.preventDefault();
    const next = tabs[(target + tabs.length) % tabs.length];
    setTab(next.id);
    tabRefs.current.get(next.id)?.focus();
  }

  const openSources = (title: string, provenance: Provenance[]) => setWhy({ title, provenance });

  if (sending.kind === "sent") {
    return (
      <div className={`${MAIN} pt-[1.875rem] pb-16`}>
        <Sent draft={draft} result={sending.result} />
      </div>
    );
  }

  return (
    <>
      <div className="relative grid min-h-[calc(100dvh-4rem)] grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr_auto] lg:grid-cols-[minmax(0,1fr)_22.5rem] lg:after:absolute lg:after:inset-y-0 lg:after:right-[22.5rem] lg:after:w-px lg:after:bg-ink/25">
        <div className={`${MAIN} pt-[1.875rem]`}>
          <p className="text-sm text-muted">
            {run ? `Waiting for you since ${at(run.created_at)}` : "Waiting for you"}
          </p>
          <div
            role="tablist"
            aria-label="Drafts"
            className="mt-3 flex [scrollbar-width:none] gap-x-6 overflow-x-auto border-b border-line max-sm:[mask-image:linear-gradient(to_right,black_82%,transparent)] [&::-webkit-scrollbar]:hidden"
          >
            {tabs.map((t, index) => {
              const on = t.id === tab;
              return (
                <button
                  key={t.id}
                  ref={(node) => {
                    if (node) tabRefs.current.set(t.id, node);
                  }}
                  type="button"
                  role="tab"
                  id={`${baseId}-tab-${t.id}`}
                  aria-selected={on}
                  aria-controls={`${baseId}-panel-${t.id}`}
                  tabIndex={on ? 0 : -1}
                  onClick={() => setTab(t.id)}
                  onKeyDown={(event) => onTabKey(event, index)}
                  className={`flex min-h-11 shrink-0 items-center gap-1.5 pb-[0.5625rem] text-[0.90625rem] whitespace-nowrap transition-colors focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ink ${
                    on ? "font-medium text-ink shadow-[inset_0_-2px_var(--color-ink)]" : "text-muted hover:text-ink"
                  }`}
                >
                  {t.label}
                  {decisions.has(t.id) ? (
                    <svg aria-hidden="true" viewBox="0 0 16 16" className="size-3.5 fill-none stroke-ink stroke-[1.8]">
                      <path d="m3.5 8.5 3 3 6-7" />
                    </svg>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
        <div className={`${MARGIN} pt-[1.875rem]`}>
          <p className="ky-aside text-[1.0625rem] text-muted">Sources</p>
        </div>

        <div className="lg:col-span-2 lg:grid lg:grid-cols-subgrid lg:content-start">
          {tabs.map((t) => (
            <div
              key={t.id}
              role="tabpanel"
              id={`${baseId}-panel-${t.id}`}
              aria-labelledby={`${baseId}-tab-${t.id}`}
              hidden={t.id !== tab}
              className="lg:col-span-2 lg:grid lg:grid-cols-subgrid lg:content-start"
            >
              {t.kind === "agenda" ? (
                <AgendaSheet
                  runId={runId}
                  draft={draft}
                  title={agendaTitle(plan)}
                  goal={run?.goal ?? null}
                  sources={sources}
                  next={nextOpen}
                  onNext={(id) => {
                    setTab(id);
                    tabRefs.current.get(id)?.focus();
                  }}
                  onOpenSources={openSources}
                />
              ) : (
                <SingleDraft
                  runId={runId}
                  draft={draft}
                  tab={t}
                  sources={sources}
                  onDecide={decide}
                  onOpenSources={openSources}
                />
              )}
            </div>
          ))}
        </div>

        <div className="sticky bottom-0 z-20 border-t border-line bg-canvas lg:col-span-2">
          <div
            className={`${MAIN} flex flex-col-reverse gap-2 pt-3.5 pb-5 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:py-4`}
          >
            <p className="text-center text-[0.8125rem] text-muted sm:text-left sm:text-base">
              <span className="sm:hidden">
                {chosen.length} of {reviewable.length} decided. Nothing is sent until you approve.
              </span>
              <span className="hidden sm:inline">
                {allDecided
                  ? "Everything has a decision."
                  : `${chosen.length} of ${itemsWords(draft.emails.length, draft.issues.length)} decided. Decide on each one to continue.`}
              </span>
            </p>
            <button
              type="button"
              className={`${BUTTON} max-sm:w-full`}
              disabled={!allDecided || sending.kind === "sending"}
              onClick={() => setConfirming(true)}
            >
              {sending.kind === "sending" ? "Sending…" : "Review and send"}
            </button>
          </div>
          {sending.kind === "error" ? (
            <div className={`${MAIN} pb-4`}>
              <ErrorState message={sending.message} onRetry={send} />
            </div>
          ) : null}
        </div>
      </div>

      <WhyPanel
        open={why !== null}
        title={why?.title ?? ""}
        provenance={why?.provenance ?? []}
        onClose={() => setWhy(null)}
      />

      {confirming ? (
        <ConfirmDialog draft={draft} decisions={chosen} onCancel={() => setConfirming(false)} onConfirm={send} />
      ) : null}
    </>
  );
}

/** The margin note of one source: its number and its name. */
function SourceNote({ note }: { note: Footnote }): JSX.Element {
  return (
    <p className="grid grid-cols-[1.5rem_minmax(0,1fr)] text-[0.84375rem] leading-[1.38]">
      <span className="pt-px text-[0.8125rem] font-semibold text-ink">{note.n}</span>
      <span className="text-[0.90625rem] font-medium text-graphite">{note.label}</span>
    </p>
  );
}

interface AgendaSheetProps {
  runId: string;
  draft: Draft;
  title: string;
  goal: string | null;
  sources: ReadonlyMap<string, Provenance[]>;
  next: DraftTab | null;
  onNext: (tabId: string) => void;
  onOpenSources: (title: string, provenance: Provenance[]) => void;
}

/** The agenda: numbered ruled lines, the margin beside them, the struck line, and what comes next. */
function AgendaSheet(props: AgendaSheetProps): JSX.Element {
  const { draft, sources } = props;
  const wide = useWideScreen();
  // On a wide screen the first line starts chosen, its Why card in the margin; on a phone no line
  // is chosen until tapped, and each line shows its sources beneath, as on the board.
  const [picked, setPicked] = useState<string | null>(null);
  const chosen = picked ?? (wide ? (draft.agenda[0]?.id ?? null) : null);
  const notes = footnotes(draft.agenda, sources);
  const sourceCount = new Set(draft.agenda.flatMap((item) => (sources.get(item.id) ?? []).map((p) => p.source_label)))
    .size;
  const removedId = useId();
  const cardRef = useRef<HTMLDivElement>(null);
  const takenOutRef = useRef<HTMLParagraphElement>(null);
  const noSourceRef = useRef<HTMLDivElement>(null);

  // The Why card floats over the margin below its line, as on the board. When it would cover the
  // "No source" note, the taken-out lines move down just far enough to stay readable.
  useLayoutEffect(() => {
    const heading = takenOutRef.current;
    if (!heading) return;
    function fit(): void {
      if (!heading) return;
      heading.style.removeProperty("margin-top");
      const card = cardRef.current?.getBoundingClientRect();
      const note = noSourceRef.current?.getBoundingClientRect();
      if (!card || !note) return;
      const overlap = card.bottom + 16 - note.top;
      if (overlap > 0) heading.style.marginTop = `${22 + overlap}px`;
    }
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [chosen, wide, sources]);

  const whyFor = (itemId: string, text: string) => {
    const provenance = sources.get(itemId);
    if (!provenance?.length) return null;
    return (
      <WhyCard
        n={notes.get(itemId)?.[0] ? String(notes.get(itemId)?.[0]?.n) : null}
        why={whyChain(provenance, text)}
        runId={props.runId}
        onOpenSources={() => props.onOpenSources(text, provenance)}
      />
    );
  };

  return (
    <>
      <div className={MAIN}>
        <h2 className="mt-4 font-heading text-[1.75rem] leading-[1.2] font-semibold text-ink">{props.title}</h2>
        <p className={STATUS}>
          {sourceCount > 0
            ? `Drafted from ${sourceCount} ${sourceCount === 1 ? "source" : "sources"}${props.goal ? ` for “${props.goal}”` : ""}.`
            : props.goal
              ? `Drafted for “${props.goal}”.`
              : "Drafted by Kyudo."}
        </p>
      </div>
      <div className={MARGIN} />

      <ol aria-label="Agenda" className="mt-3.5 lg:col-span-2 lg:grid lg:grid-cols-subgrid">
        {draft.agenda.map((item, index) => {
          const on = item.id === chosen;
          const lineNotes = notes.get(item.id) ?? [];
          return (
            <li key={item.id} className="lg:col-span-2 lg:grid lg:grid-cols-subgrid">
              <div className={MAIN}>
                <div
                  className={`border-b border-line transition-[background-color,box-shadow] ${index === 0 ? "border-t" : ""} ${
                    on ? "bg-tint shadow-[-1.5rem_0_0_var(--color-tint),1.5rem_0_0_var(--color-tint)]" : ""
                  }`}
                >
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => setPicked(item.id)}
                    className="group relative flex min-h-[3.375rem] w-full items-center text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink"
                  >
                    <span
                      aria-hidden="true"
                      className="absolute -left-10 hidden font-heading text-[1.0625rem] text-muted sm:block"
                    >
                      {index + 1}
                    </span>
                    <span className="py-2.5 pr-1 font-heading text-[1.3125rem] leading-[1.3] text-graphite decoration-1 underline-offset-[5px] group-hover:text-ink group-hover:underline">
                      {item.text}
                    </span>
                  </button>
                  {lineNotes.length > 0 ? (
                    <p className="-mt-1 flex flex-wrap gap-x-3.5 pb-2.5 text-[0.8125rem] text-muted lg:hidden">
                      {lineNotes.map((note) => (
                        <span key={note.n}>
                          <b className="font-semibold text-ink">{note.n}</b> <span>{note.label}</span>
                        </span>
                      ))}
                    </p>
                  ) : null}
                </div>
                {on && !wide ? <div className="mt-3 mb-5">{whyFor(item.id, item.text)}</div> : null}
              </div>
              <div className={`${MARGIN} pt-4`}>
                {on && wide ? (
                  <div ref={cardRef} className="absolute -top-1 right-4 left-[1.125rem] z-10">
                    {whyFor(item.id, item.text)}
                  </div>
                ) : (
                  <div className="flex flex-col gap-0.5">
                    {lineNotes.map((note) => (
                      <SourceNote key={note.n} note={note} />
                    ))}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {draft.removed.length > 0 ? (
        <>
          <p ref={takenOutRef} id={removedId} className={`${MAIN} ${STATUS} mt-[1.375rem] max-lg:sr-only`}>
            Taken out by the Evidence Checker
          </p>
          <div className={MARGIN} />
          <ol aria-labelledby={removedId} className="lg:col-span-2 lg:mt-2 lg:grid lg:grid-cols-subgrid">
            {draft.removed.map((line, index) => (
              <li key={line.item_id} className="lg:col-span-2 lg:grid lg:grid-cols-subgrid">
                <div className={MAIN}>
                  <div className={`border-b border-line ${index === 0 ? "lg:border-t" : ""}`}>
                    <div className="flex min-h-[3.375rem] items-center">
                      <span className="relative inline-block py-2.5 pr-1 font-heading text-[1.3125rem] leading-[1.3] text-muted">
                        {line.text}
                        <span
                          aria-hidden="true"
                          className="absolute inset-x-0 top-[54%] h-0.5 origin-left bg-no-source motion-safe:animate-[ky-strike_700ms_cubic-bezier(0.23,1,0.32,1)_400ms_both]"
                        />
                      </span>
                    </div>
                    <p className="-mt-1 flex items-center gap-1.5 pb-2.5 text-[0.8125rem] text-no-source lg:hidden">
                      <span aria-hidden="true">✕</span>
                      Taken out: no source
                    </p>
                  </div>
                </div>
                <div
                  ref={index === 0 ? noSourceRef : undefined}
                  className="hidden grid-cols-[1.5rem_minmax(0,1fr)] text-[0.84375rem] leading-[1.38] text-muted lg:grid lg:pt-4 lg:pr-6 lg:pl-8"
                >
                  <span aria-hidden="true" className="pt-px text-[0.8125rem] font-semibold text-no-source">
                    ✕
                  </span>
                  <p>
                    <b className="block text-[0.90625rem] font-medium text-no-source">No source</b>
                    Nothing Kyudo read says this.
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </>
      ) : null}

      <div className={`${MAIN} mt-10 mb-10 flex flex-wrap items-center gap-x-3.5 gap-y-2`}>
        {props.next ? (
          <button
            type="button"
            className={`${BUTTON} py-3 max-sm:w-full max-sm:whitespace-normal`}
            onClick={() => props.next && props.onNext(props.next.id)}
          >
            Next: {props.next.label}
          </button>
        ) : null}
        <span className="text-sm text-muted max-sm:hidden sm:ml-2">Nothing is sent until you approve.</span>
      </div>
      <div className={MARGIN} />
    </>
  );
}

interface SingleDraftProps {
  runId: string;
  draft: Draft;
  tab: DraftTab;
  sources: ReadonlyMap<string, Provenance[]>;
  onDecide: (decision: Decision) => void;
  onOpenSources: (title: string, provenance: Provenance[]) => void;
}

/** One e-mail or GitLab issue on its own tab, its sources and "Why?" in the margin. */
function SingleDraft({ runId, draft, tab, sources, onDecide, onOpenSources }: SingleDraftProps): JSX.Element {
  const mail = draft.emails.find((m) => m.id === tab.id);
  const issue = draft.issues.find((i) => i.id === tab.id);
  const title = mail?.subject ?? issue?.title ?? tab.label;
  const provenance = sources.get(tab.id) ?? [];
  const notes = footnotes([{ id: tab.id }], sources).get(tab.id) ?? [];
  const marks = notes.map((note) => String(note.n));
  const wide = useWideScreen();
  const why = provenance.length ? (
    <WhyCard
      n={marks[0] ?? null}
      why={whyChain(provenance, title, mail ? "E-mail" : "GitLab issue")}
      runId={runId}
      onOpenSources={() => onOpenSources(title, provenance)}
    />
  ) : null;

  return (
    <>
      <div className={`${MAIN} pb-10`}>
        {mail ? <EmailDraftCard draft={mail} footnotes={marks} onDecide={onDecide} /> : null}
        {issue ? <IssueDraftCard draft={issue} footnotes={marks} onDecide={onDecide} /> : null}
        {why && !wide ? <div className="mt-8">{why}</div> : null}
      </div>
      <div className={`${MARGIN} pt-4`}>
        <div className="flex flex-col gap-1">
          {notes.map((note) => (
            <SourceNote key={note.n} note={note} />
          ))}
        </div>
        {why && wide ? <div className="mt-5 -ml-3.5">{why}</div> : null}
      </div>
    </>
  );
}
