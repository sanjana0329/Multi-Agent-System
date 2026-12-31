// Owner: M01 Shiv
/**
 * How the inbox and the draft page name each draft: the agenda first, then every e-mail by the
 * people it goes to, then every GitLab issue; who wrote it, when, and how many sources it rests
 * on. Pure, so the inbox list, the draft tabs and the tests agree word for word.
 */
import { shortLabel } from "@/components/memory/graphLayout";
import type { Draft, Person, RunSummary } from "@/lib/contracts";
import { formatDayTime } from "@/lib/format";

export type DraftKind = "agenda" | "mail" | "issue";

export interface InboxEntry {
  /** "agenda", or the e-mail's or issue's id. */
  id: string;
  kind: DraftKind;
  title: string;
  sub: string;
  /** "4 sources". */
  sources: string;
  /** "1 line taken out", only on the agenda. */
  removed: string | null;
  /** The draft page, opened on this draft. */
  href: string;
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** "Mon 14 Dec at 09:30". */
const when = (iso: string) => formatDayTime(iso).replace(", ", " at ");

/** "Anna Müller", "Jonas Becker and Lena Schmidt", or "the group" for three people or more. */
export function recipientsLabel(to: string[], people: Person[]): string {
  if (to.length >= 3) return "the group";
  const names = to.map((address) => people.find((person) => person.email === address)?.display_name ?? address);
  return names.join(" and ");
}

/** Every draft of one run, in the order the person reads them. */
export function inboxEntries(run: RunSummary, draft: Draft, people: Person[], agendaTitle: string): InboxEntry[] {
  const at = when(run.created_at);
  const page = `/inbox/${run.id}`;
  const entries: InboxEntry[] = [];
  if (draft.agenda.length > 0) {
    entries.push({
      id: "agenda",
      kind: "agenda",
      title: agendaTitle,
      sub: `From “${run.goal}”, ${at}`,
      sources: plural(new Set(draft.agenda.flatMap((item) => item.fact_ids)).size, "source"),
      removed: draft.removed.length > 0 ? `${plural(draft.removed.length, "line")} taken out` : null,
      href: page,
    });
  }
  for (const mail of draft.emails) {
    entries.push({
      id: mail.id,
      kind: "mail",
      title: `E-mail to ${recipientsLabel(mail.to, people)}: ${mail.subject}`,
      sub: `Written by Communication, ${at}`,
      sources: plural(mail.fact_ids.length, "source"),
      removed: null,
      href: `${page}?item=${mail.id}`,
    });
  }
  for (const issue of draft.issues) {
    entries.push({
      id: issue.id,
      kind: "issue",
      title: `New GitLab issue: ${issue.title}`,
      sub: `Prepared by Project, ${at}`,
      sources: plural(issue.fact_ids.length, "source"),
      removed: null,
      href: `${page}?item=${issue.id}`,
    });
  }
  return entries;
}

/** The italic line under the inbox title. */
export function waitingLine(count: number): string {
  if (count === 0) return "Nothing is waiting for you. Kyudo sends nothing without your approval.";
  return `${plural(count, "draft")} ${count === 1 ? "is" : "are"} waiting for you. Nothing is sent until you approve.`;
}

export interface DraftTab {
  id: string;
  kind: DraftKind;
  label: string;
}

/** One tab per draft on the draft page. */
export function draftTabs(draft: Draft, people: Person[]): DraftTab[] {
  return [
    ...(draft.agenda.length > 0 ? [{ id: "agenda", kind: "agenda" as const, label: "Agenda" }] : []),
    ...draft.emails.map((mail) => ({
      id: mail.id,
      kind: "mail" as const,
      label: `E-mail to ${recipientsLabel(mail.to, people)}`,
    })),
    ...draft.issues.map((issue) => ({
      id: issue.id,
      kind: "issue" as const,
      label: `GitLab issue: ${shortLabel(issue.title, 24)}`,
    })),
  ];
}
