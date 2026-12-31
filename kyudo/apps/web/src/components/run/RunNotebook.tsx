"use client";

// Owner: M01 Shiv
/**
 * The notebook a run writes into once its agents have read: the agenda on ruled lines, each line
 * with its footnote number, and its sources in the margin beside it. A line the Evidence Checker
 * took out stays visible, struck through in wine, with the reason in the margin. When the draft
 * arrives the lines are written one by one and each footnote number flies over from the margin.
 * Tabs show the e-mails and GitLab issues; "Review the draft" leads to the approval.
 */
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import Link from "next/link";
import { type JSX, type KeyboardEvent, useEffect, useRef, useState } from "react";
import { ErrorState } from "@/components/ui/states";
import { ApiError, getDraft, getProvenance } from "@/lib/api";
import type { LogLine } from "@/components/run/runModel";
import type { Draft, Plan, Provenance } from "@/lib/contracts";
import { agentLabel, formatDay } from "@/lib/format";
import { usePeople } from "@/lib/hooks/usePeople";
import { personName } from "@/lib/people";

gsap.registerPlugin(useGSAP);

export interface RunNotebookProps {
  runId: string;
  plan: Plan | null;
  /** True once the Evidence Checker is done: the draft can be read. */
  ready: boolean;
  /** The run was approved and sent. */
  approved: boolean;
  /** What is being written now, while the draft is not ready ("Meeting is writing the agenda."). */
  writing: string;
  /** The facts the agents kept, shown on the ruled lines while the agenda is being written. */
  reading?: ReadingFact[];
}

type ReadingFact = Extract<LogLine, { kind: "fact" }>;

type Tab = "agenda" | "emails" | "issues";
type Loaded = { kind: "waiting" } | { kind: "error"; message: string } | { kind: "ready"; draft: Draft };

const reducedMotion = (): boolean =>
  typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** "Agenda for Thu 17 Dec": a week after the minutes the Meeting agent read, else "the next meeting". */
export function agendaTitle(plan: Plan | null): string {
  const minutes = plan?.tasks.find((task) => task.agent === "meeting")?.parameters.minutes;
  if (typeof minutes !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(minutes)) return "Agenda for the next meeting";
  const next = new Date(`${minutes}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 7);
  return `Agenda for ${formatDay(next.toISOString().slice(0, 10))}`;
}

export function RunNotebook({ runId, plan, ready, approved, writing, reading = [] }: RunNotebookProps): JSX.Element {
  const [loaded, setLoaded] = useState<Loaded>({ kind: "waiting" });
  const [tab, setTab] = useState<Tab>("agenda");
  const [sources, setSources] = useState<Map<string, Provenance[]>>(new Map());
  const [attempt, setAttempt] = useState(0);
  const scope = useRef<HTMLDivElement>(null);
  const { people } = usePeople();

  useEffect(() => {
    if (!ready) return;
    let active = true;
    getDraft(runId)
      .then((draft) => {
        if (!active) return;
        setLoaded({ kind: "ready", draft });
        void Promise.allSettled(draft.agenda.map((item) => getProvenance(runId, item.id))).then((results) => {
          if (!active) return;
          const found = new Map<string, Provenance[]>();
          results.forEach((result, index) => {
            if (result.status === "fulfilled") found.set(draft.agenda[index].id, result.value);
          });
          setSources(found);
        });
      })
      .catch((error: unknown) => {
        if (active)
          setLoaded({
            kind: "error",
            message: error instanceof ApiError ? error.message : "The draft could not be loaded. Please try again.",
          });
      });
    return () => {
      active = false;
    };
  }, [runId, ready, attempt]);

  const draft = loaded.kind === "ready" ? loaded.draft : null;

  // The lines are written one by one, the line without a source is struck through, then the
  // approval appears. Once, when the draft arrives.
  useGSAP(
    () => {
      if (!draft || reducedMotion()) return;
      const root = scope.current;
      if (!root) return;
      const timeline = gsap.timeline({ defaults: { ease: "power3.out" } });
      const lines = gsap.utils.toArray<HTMLElement>("[data-line]", root);
      lines.forEach((line, index) => {
        const at = 0.35 + index * 0.75;
        const text = line.querySelector<HTMLElement>("[data-text]");
        if (text)
          timeline.fromTo(text, { clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)", duration: 0.6 }, at);
      });
      const struck = gsap.utils.toArray<HTMLElement>("[data-strike]", root);
      const end = 0.35 + lines.length * 0.75;
      timeline.fromTo(struck, { scaleX: 0 }, { scaleX: 1, duration: 0.45, ease: "power2.inOut" }, end + 0.4);
      timeline.from("[data-approve]", { opacity: 0, y: 6, duration: 0.5 }, end + 0.9);
    },
    { scope, dependencies: [draft] },
  );

  const tabs: { key: Tab; label: string }[] = [
    { key: "agenda", label: "Agenda" },
    { key: "emails", label: `E-mails (${draft?.emails.length ?? 0})` },
    { key: "issues", label: `GitLab issues (${draft?.issues.length ?? 0})` },
  ];

  /** Arrow keys move between the tabs, as in every tab list. */
  function onTabKey(event: KeyboardEvent<HTMLButtonElement>, index: number): void {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    const next = (index + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length;
    setTab(tabs[next].key);
    document.getElementById(`notebook-tab-${tabs[next].key}`)?.focus();
  }

  return (
    <div
      ref={scope}
      className="grid min-h-full grid-cols-1 transition-opacity duration-500 lg:grid-cols-[minmax(0,1fr)_22.5rem] starting:opacity-0"
    >
      {/* Head row: tabs and the title; "Sources" over the margin. */}
      <div className="px-5 pt-4 sm:px-10 lg:pr-14 lg:pl-24">
        <div role="tablist" aria-label="Draft" className="flex gap-6 border-b border-line text-[14.5px] text-muted">
          {tabs.map((item, index) => (
            <button
              key={item.key}
              id={`notebook-tab-${item.key}`}
              type="button"
              role="tab"
              aria-selected={tab === item.key}
              aria-controls="notebook-panel"
              tabIndex={tab === item.key ? 0 : -1}
              onClick={() => setTab(item.key)}
              onKeyDown={(event) => onTabKey(event, index)}
              className={[
                "min-h-9 pb-[9px] transition-colors",
                tab === item.key ? "font-medium text-ink shadow-[inset_0_-2px_0_var(--ky-ink)]" : "hover:text-ink",
              ].join(" ")}
            >
              {item.label}
            </button>
          ))}
        </div>
        <h2 className="ky-display mt-4 text-[1.75rem] text-ink">
          {tab === "agenda" ? agendaTitle(plan) : tab === "emails" ? "E-mails to the group" : "Issues for GitLab"}
        </h2>
      </div>
      <div className="hidden border-l border-ink/25 px-8 pt-[1.375rem] lg:block">
        <p className="ky-aside text-[1.0625rem] text-muted">Sources</p>
      </div>

      <div id="notebook-panel" role="tabpanel" aria-labelledby={`notebook-tab-${tab}`} className="contents">
        {loaded.kind === "error" ? (
          <div className="px-5 pt-6 sm:px-10 lg:col-span-2 lg:pl-24">
            <ErrorState
              message={loaded.message}
              onRetry={() => {
                setLoaded({ kind: "waiting" });
                setAttempt((n) => n + 1);
              }}
            />
          </div>
        ) : !draft ? (
          <Writing writing={writing} reading={reading} />
        ) : tab === "agenda" && draft.agenda.length + draft.removed.length === 0 ? (
          <RuledList label="Agenda lines" items={[]} empty="No agenda lines in this draft." />
        ) : tab === "agenda" ? (
          <AgendaLines draft={draft} sources={sources} />
        ) : tab === "emails" ? (
          <RuledList
            label="E-mails"
            items={draft.emails.map((mail) => ({
              id: mail.id,
              text: mail.subject,
              note: `To ${mail.to.map((address) => personName(people, address)).join(" and ")}`,
            }))}
            empty="No e-mails in this draft."
          />
        ) : (
          <RuledList
            label="GitLab issues"
            items={draft.issues.map((issue) => ({
              id: issue.id,
              text: issue.title,
              note: issue.due ? `Due ${formatDay(issue.due)}` : "No due date",
            }))}
            empty="No new issues: everything on the agenda is already tracked in GitLab."
          />
        )}
      </div>

      <div data-approve className="flex flex-wrap items-center gap-3.5 px-5 pt-8 pb-7 sm:px-10 lg:pr-14 lg:pl-24">
        {approved ? (
          <>
            <span className="inline-flex items-center gap-2 rounded-sm bg-graphite px-[22px] py-[13px] font-medium text-canvas">
              Approved and sent
            </span>
            <Link href={`/inbox/${runId}`} className="link-draw min-h-11 content-center text-base text-ink">
              See what was sent
            </Link>
          </>
        ) : (
          <>
            {/* The link exists only once there is a draft to review; until then a quiet label stands in. */}
            {draft ? (
              <Link
                href={`/inbox/${runId}`}
                className="press inline-flex min-h-12 items-center rounded-sm bg-ink px-[22px] text-base font-medium text-on-ink hover:bg-ink/90"
              >
                Review the draft
              </Link>
            ) : (
              <span className="inline-flex min-h-12 items-center rounded-sm bg-ink px-[22px] text-base font-medium text-on-ink opacity-40">
                Review the draft
              </span>
            )}
            <span className="ml-2 text-sm text-muted">Nothing is sent until you approve.</span>
          </>
        )}
      </div>
      <div aria-hidden="true" className="hidden border-l border-ink/25 lg:block" />
    </div>
  );
}

/** What is being written now, over the facts it is written from (or ruled lines waiting to be written). */
function Writing({ writing, reading }: { writing: string; reading: ReadingFact[] }): JSX.Element {
  const facts = [...reading].sort((a, b) => a.number - b.number);
  return (
    <>
      <div className="px-5 sm:px-10 lg:pr-14 lg:pl-24">
        <p className="ky-aside mt-3 text-[1.0625rem] text-muted">
          {writing}
          <span aria-hidden="true" className="ky-dots ml-1.5 inline-flex gap-[3px] align-[3px]">
            <span className="size-1 rounded-full bg-muted" />
            <span className="size-1 rounded-full bg-muted" />
            <span className="size-1 rounded-full bg-muted" />
          </span>
        </p>
        {facts.length > 0 ? (
          <>
            <p id="notebook-reading" className="mt-6 text-sm text-muted">
              Written from these facts in the shared memory
            </p>
            <ol aria-labelledby="notebook-reading" className="mt-2 border-t border-line">
              {facts.map((fact) => (
                <li
                  key={fact.number}
                  className="flex min-h-[54px] items-center gap-3 border-b border-line py-2 transition-[opacity,translate] duration-300 ease-ky starting:translate-y-1 starting:opacity-0"
                >
                  <span className="ky-badge">{fact.number}</span>
                  <span className="text-base text-graphite">
                    {fact.title}
                    <small className="block text-sm text-muted">{fact.source}</small>
                  </span>
                </li>
              ))}
            </ol>
          </>
        ) : null}
        <div aria-hidden="true" className={facts.length > 0 ? "hidden" : "mt-3.5 border-t border-line"}>
          {[0, 1, 2, 3, 4].map((line) => (
            <div key={line} className="relative h-[54px] border-b border-line">
              <span className="absolute top-1/2 -left-10 hidden -translate-y-1/2 font-heading text-[17px] text-muted/50 lg:block">
                {line + 1}
              </span>
            </div>
          ))}
        </div>
      </div>
      <div aria-hidden="true" className="hidden border-l border-ink/25 lg:block" />
    </>
  );
}

/** "GitLab #14 and Minutes Thu 10 Dec" / "Found by Project and Meeting" for one line's sources. */
function sourceNote(found: Provenance[] | undefined): { title: string; by: string } | null {
  if (!found || found.length === 0) return null;
  const labels = [...new Set(found.map((proof) => proof.source_label))];
  const agents = [...new Set(found.map((proof) => agentLabel(proof.agent)))];
  return { title: labels.join(" and "), by: `Found by ${agents.join(" and ")}` };
}

function AgendaLines({ draft, sources }: { draft: Draft; sources: Map<string, Provenance[]> }): JSX.Element {
  return (
    <ol aria-label="Agenda lines" className="lg:col-span-2 lg:grid lg:grid-cols-subgrid">
      {draft.agenda.map((item, index) => {
        const note = sourceNote(sources.get(item.id));
        return (
          <li key={item.id} data-line className="group lg:col-span-2 lg:grid lg:grid-cols-subgrid">
            <div className="px-5 sm:px-10 lg:pr-14 lg:pl-24">
              <p
                className={[
                  "relative flex min-h-[54px] items-center border-b border-line py-3 transition-[background-color,box-shadow] duration-200",
                  "group-hover:bg-tint group-hover:shadow-[-24px_0_0_var(--ky-tint),24px_0_0_var(--ky-tint)]",
                  index === 0 ? "border-t" : "",
                ].join(" ")}
              >
                <span
                  aria-hidden="true"
                  className="absolute -left-10 hidden font-heading text-[17px] text-muted lg:block"
                >
                  {index + 1}
                </span>
                <span data-text className="ky-letter text-[1.3125rem] leading-[1.3] text-graphite">
                  {item.text}
                </span>
              </p>
            </div>
            <aside className="grid grid-cols-[24px_1fr] content-center border-line px-5 pb-3 text-[13.5px] leading-[1.38] text-muted sm:px-10 lg:border-l lg:border-ink/25 lg:px-8 lg:py-2">
              <span data-note-number className="pt-px font-body text-[13px] font-semibold text-ink">
                {index + 1}
              </span>
              <span>
                <b className="block text-[14.5px] font-medium text-graphite">{note?.title ?? "Sources"}</b>
                {note?.by ?? "Loading where it came from…"}
              </span>
            </aside>
          </li>
        );
      })}
      {draft.removed.map((item) => (
        <li key={item.item_id} className="lg:col-span-2 lg:grid lg:grid-cols-subgrid">
          <div className="px-5 sm:px-10 lg:pr-14 lg:pl-24">
            <p className="relative flex min-h-[54px] items-center border-b border-line py-3 opacity-60">
              <span
                aria-hidden="true"
                className="absolute -left-10 hidden font-heading text-[17px] text-muted lg:block"
              >
                {draft.agenda.length + 1}
              </span>
              <span className="ky-letter relative text-[1.3125rem] leading-[1.3] text-muted">
                <span className="sr-only">Taken out: </span>
                {item.text}
                <span
                  data-strike
                  aria-hidden="true"
                  className="absolute inset-x-0 top-[54%] h-0.5 origin-left bg-no-source"
                />
              </span>
            </p>
          </div>
          <aside className="grid grid-cols-[24px_1fr] content-center px-5 pb-3 text-[13.5px] leading-[1.38] text-no-source sm:px-10 lg:border-l lg:border-ink/25 lg:px-8 lg:py-2">
            <span aria-hidden="true" className="pt-px text-[13px] font-semibold">
              ✕
            </span>
            <span>
              <b className="block text-[14.5px] font-medium">Taken out</b>
              {item.reason.replace(/^No source for:.*/, "No source was found for this line.")}
            </span>
          </aside>
        </li>
      ))}
    </ol>
  );
}

function RuledList(props: {
  label: string;
  items: { id: string; text: string; note: string }[];
  empty: string;
}): JSX.Element {
  return (
    <>
      <div className="px-5 sm:px-10 lg:pr-14 lg:pl-24">
        {props.items.length === 0 ? (
          <p className="mt-6 text-base text-muted">{props.empty}</p>
        ) : (
          <ol aria-label={props.label} className="mt-3.5 border-t border-line">
            {props.items.map((item, index) => (
              <li
                key={item.id}
                className="relative flex min-h-[54px] flex-col justify-center border-b border-line py-2.5"
              >
                <span
                  aria-hidden="true"
                  className="absolute -left-10 hidden font-heading text-[17px] text-muted lg:block"
                >
                  {index + 1}
                </span>
                <span className="ky-letter text-[1.3125rem] leading-[1.3] text-graphite">{item.text}</span>
                <span className="text-sm text-muted">{item.note}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
      <div aria-hidden="true" className="hidden border-l border-ink/25 lg:block" />
    </>
  );
}
