import { describe, expect, it } from "vitest";
import { draftTabs, inboxEntries, recipientsLabel, waitingLine } from "@/components/inbox/inboxModel";
import { demoDraft } from "@/mocks/draft";
import { demoPeople } from "@/mocks/people";
import { demoRuns } from "@/mocks/runs";

const run = demoRuns[0];

describe("the inbox", () => {
  it("names who an e-mail goes to by name, and a larger group as the group", () => {
    expect(recipientsLabel(["anna.mueller@example.org"], demoPeople)).toBe("Anna Müller");
    expect(recipientsLabel(["jonas.becker@example.org", "lena.schmidt@example.org"], demoPeople)).toBe(
      "Jonas Becker and Lena Schmidt",
    );
    expect(
      recipientsLabel(["jonas.becker@example.org", "anna.mueller@example.org", "lena.schmidt@example.org"], demoPeople),
    ).toBe("the group");
    expect(recipientsLabel(["guest@example.org"], demoPeople)).toBe("guest@example.org");
  });

  it("lists the agenda first, then each e-mail and each GitLab issue, with who wrote it and its sources", () => {
    const entries = inboxEntries(run, demoDraft, demoPeople, "Agenda for Thu 17 Dec");
    expect(entries.map((entry) => entry.title)).toEqual([
      "Agenda for Thu 17 Dec",
      "E-mail to Jonas Becker and Lena Schmidt: Thursday's meeting: SSE reconnect (#14) due Fri 18 Dec",
      "E-mail to Anna Müller: Your abstract is due Fri 18 Dec",
      "E-mail to Khushal Senghani: A new date for your thesis outline",
      "New GitLab issue: Send the abstract draft to Clara Weber",
      "New GitLab issue: Propose a new outline date",
    ]);
    expect(entries[0]).toMatchObject({
      kind: "agenda",
      sub: "From “Review all open tasks and deadlines before the winter break”, Mon 14 Dec at 09:30",
      sources: "10 sources",
      removed: "1 line taken out",
      href: `/inbox/${run.id}`,
    });
    expect(entries[2]).toMatchObject({
      kind: "mail",
      sub: "Written by Communication, Mon 14 Dec at 09:30",
      sources: "2 sources",
      removed: null,
      href: `/inbox/${run.id}?item=e2`,
    });
    expect(entries[4]).toMatchObject({
      kind: "issue",
      sub: "Prepared by Project, Mon 14 Dec at 09:30",
      sources: "1 source",
    });
  });

  it("says how many drafts wait, and that nothing is sent before approval", () => {
    expect(waitingLine(6)).toBe("6 drafts are waiting for you. Nothing is sent until you approve.");
    expect(waitingLine(1)).toBe("1 draft is waiting for you. Nothing is sent until you approve.");
    expect(waitingLine(0)).toBe("Nothing is waiting for you. Kyudo sends nothing without your approval.");
  });

  it("gives the draft page one tab per draft, named the way the inbox names it", () => {
    expect(draftTabs(demoDraft, demoPeople).map((tab) => [tab.id, tab.label])).toEqual([
      ["agenda", "Agenda"],
      ["e1", "E-mail to Jonas Becker and Lena Schmidt"],
      ["e2", "E-mail to Anna Müller"],
      ["e3", "E-mail to Khushal Senghani"],
      ["i1", "GitLab issue: Send the abstract draft…"],
      ["i2", "GitLab issue: Propose a new outline…"],
    ]);
  });
});
