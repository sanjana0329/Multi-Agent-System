import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import InboxPage from "@/app/inbox/[id]/page";
import { AgendaReview } from "@/components/inbox/AgendaReview";
import { EmailDraftCard } from "@/components/inbox/EmailDraftCard";
import { IssueDraftCard } from "@/components/inbox/IssueDraftCard";
import { RemovedItems } from "@/components/inbox/RemovedItems";
import type * as Api from "@/lib/api";
import { demoDraft } from "@/mocks/draft";

const reminder = demoDraft.emails[1];

// The page reads its run id from the URL. The real mock API answers; we only watch what is sent.
vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "run-demo-001" }),
  useSearchParams: vi.fn(() => new URLSearchParams()),
}));
vi.mock("@/lib/api", async (importOriginal) => {
  const real = await importOriginal<typeof Api>();
  return { ...real, submitDecision: vi.fn(real.submitDecision) };
});
const { submitDecision } = await import("@/lib/api");
const { useSearchParams } = await import("next/navigation");

beforeEach(() => {
  vi.mocked(submitDecision).mockClear();
  vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams() as never);
});

function emailCard(): HTMLElement {
  return screen.getByRole("article", { name: reminder.subject });
}

describe("agenda review", () => {
  it("each line shows its kind and who owns it, by name", async () => {
    render(<AgendaReview items={demoDraft.agenda} onWhy={() => {}} />);
    const lines = within(screen.getByRole("list", { name: "Agenda" })).getAllByRole("listitem");

    expect(within(lines[0]).getByText("Deadline")).toBeVisible();
    expect(await within(lines[0]).findByText("Owner Jonas Becker")).toBeVisible();
    // The papers line has no owner, so it says nothing about one.
    expect(within(lines[3]).getByText("Paper")).toBeVisible();
    expect(within(lines[3]).queryByText(/Owner/)).not.toBeInTheDocument();
  });

  it("each line shows how far the Evidence Checker got", () => {
    render(<AgendaReview items={demoDraft.agenda} onWhy={() => {}} />);
    const lines = within(screen.getByRole("list", { name: "Agenda" })).getAllByRole("listitem");

    // The papers line (a4) has an arXiv summary nobody has checked yet; every other line is verified.
    expect(lines.map((line) => within(line).queryByText(/^(Verified|Not checked)$/)?.textContent)).toEqual([
      "Verified",
      "Verified",
      "Verified",
      "Not checked",
      "Verified",
    ]);
  });

  it("Why? tells the page which line was asked about", async () => {
    const user = userEvent.setup();
    const onWhy = vi.fn();
    render(<AgendaReview items={demoDraft.agenda} onWhy={onWhy} />);

    await user.click(screen.getByRole("button", { name: `Why? ${demoDraft.agenda[2].text}` }));
    expect(onWhy).toHaveBeenCalledWith("a3");
  });
});

describe("e-mail draft card", () => {
  it("shows the text without small source numbers; the sources stay in the margin", () => {
    render(<EmailDraftCard draft={demoDraft.emails[0]} footnotes={["1", "2"]} onDecide={() => {}} />);
    const card = screen.getByRole("article", { name: demoDraft.emails[0].subject });
    expect(card.querySelector("sup")).toBeNull();
  });

  it("names the people it goes to", async () => {
    render(<EmailDraftCard draft={demoDraft.emails[0]} onDecide={() => {}} />);
    const card = screen.getByRole("article", { name: demoDraft.emails[0].subject });
    expect(await within(card).findByText("To Jonas Becker, Lena Schmidt")).toBeVisible();
  });

  it("edit keeps the edited text in the decision", async () => {
    const user = userEvent.setup();
    const onDecide = vi.fn();
    render(<EmailDraftCard draft={reminder} onDecide={onDecide} />);

    await user.click(within(emailCard()).getByRole("button", { name: "Edit first" }));
    const text = within(emailCard()).getByRole("textbox", { name: "E-mail text" });
    await user.clear(text);
    await user.type(text, "Hi Anna, a short reminder: your abstract is due Fri 18 Dec.");
    await user.click(within(emailCard()).getByRole("button", { name: "Save and approve" }));

    expect(onDecide).toHaveBeenCalledWith({
      id: "e2",
      decision: "edit",
      text: "Hi Anna, a short reminder: your abstract is due Fri 18 Dec.",
    });
    // The card now previews the edited text, not the original draft.
    expect(within(emailCard()).getByText("Hi Anna, a short reminder: your abstract is due Fri 18 Dec.")).toBeVisible();
    expect(within(emailCard()).getByText("Approved with your edit")).toBeVisible();
  });

  it("approving again after an edit still sends the edited text", async () => {
    const user = userEvent.setup();
    const onDecide = vi.fn();
    render(<EmailDraftCard draft={reminder} onDecide={onDecide} />);

    await user.click(within(emailCard()).getByRole("button", { name: "Edit first" }));
    await user.type(within(emailCard()).getByRole("textbox", { name: "E-mail text" }), " P.S. thanks!");
    await user.click(within(emailCard()).getByRole("button", { name: "Save and approve" }));
    await user.click(within(emailCard()).getByRole("button", { name: "Change decision" }));
    await user.click(within(emailCard()).getByRole("button", { name: "Approve" }));

    // What you see is what is sent: the edited text, not the original draft.
    expect(onDecide).toHaveBeenLastCalledWith({ id: "e2", decision: "edit", text: `${reminder.body} P.S. thanks!` });
    expect(within(emailCard()).getByText("Approved with your edit")).toBeVisible();
  });

  it("cancelling an edit keeps the original text and decides nothing", async () => {
    const user = userEvent.setup();
    const onDecide = vi.fn();
    render(<EmailDraftCard draft={reminder} onDecide={onDecide} />);

    await user.click(within(emailCard()).getByRole("button", { name: "Edit first" }));
    await user.type(within(emailCard()).getByRole("textbox", { name: "E-mail text" }), " P.S. thanks!");
    await user.click(within(emailCard()).getByRole("button", { name: "Cancel edit" }));

    expect(onDecide).not.toHaveBeenCalled();
    expect(within(emailCard()).queryByText(/P\.S\. thanks!/)).not.toBeInTheDocument();
    expect(within(emailCard()).getByRole("button", { name: "Approve" })).toBeVisible();
  });

  it("reject marks the e-mail as not sent, and the choice can be changed", async () => {
    const user = userEvent.setup();
    const onDecide = vi.fn();
    render(<EmailDraftCard draft={reminder} onDecide={onDecide} />);

    await user.click(within(emailCard()).getByRole("button", { name: "Reject" }));
    expect(onDecide).toHaveBeenCalledWith({ id: "e2", decision: "reject" });
    expect(within(emailCard()).getByText("Rejected · will not be sent")).toBeVisible();

    await user.click(within(emailCard()).getByRole("button", { name: "Change decision" }));
    await user.click(within(emailCard()).getByRole("button", { name: "Approve" }));
    expect(onDecide).toHaveBeenLastCalledWith({ id: "e2", decision: "approve" });
    expect(within(emailCard()).getByText("Approved")).toBeVisible();
  });
});

describe("GitLab issue card", () => {
  const [abstractIssue] = demoDraft.issues;

  function issueCard(): HTMLElement {
    return screen.getByRole("article", { name: abstractIssue.title });
  }

  it("says it is a new GitLab issue, when it is due, and reads its source as plain words", () => {
    render(<IssueDraftCard draft={abstractIssue} onDecide={() => {}} />);

    expect(within(issueCard()).getByText("New GitLab issue · due Wed 16 Dec")).toBeVisible();
    expect(within(issueCard()).getByText(/Source: Minutes Thu 10 Dec$/)).toBeVisible();
    expect(issueCard()).not.toHaveTextContent("](https://");
  });

  it("edit keeps the edited description in the decision", async () => {
    const user = userEvent.setup();
    const onDecide = vi.fn();
    render(<IssueDraftCard draft={abstractIssue} onDecide={onDecide} />);

    await user.click(within(issueCard()).getByRole("button", { name: "Edit first" }));
    const text = within(issueCard()).getByRole("textbox", { name: "Issue description" });
    await user.clear(text);
    await user.type(text, "Anna sends the draft to Clara by Wednesday.");
    await user.click(within(issueCard()).getByRole("button", { name: "Save and approve" }));

    expect(onDecide).toHaveBeenLastCalledWith({
      id: "i1",
      decision: "edit",
      text: "Anna sends the draft to Clara by Wednesday.",
    });
  });

  it("reject says the issue will not be created", async () => {
    const user = userEvent.setup();
    render(<IssueDraftCard draft={abstractIssue} onDecide={() => {}} />);

    await user.click(within(issueCard()).getByRole("button", { name: "Reject" }));

    expect(within(issueCard()).getByText("Rejected · will not be created")).toBeVisible();
  });
});

describe("removed items", () => {
  it("removed items show their reasons once the list is opened", async () => {
    const user = userEvent.setup();
    render(<RemovedItems items={demoDraft.removed} />);

    const toggle = screen.getByRole("button", { name: "1 line removed by the Evidence Checker" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("No source for: room booking")).not.toBeInTheDocument();

    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    const removed = screen.getByRole("list", { name: "Removed by the Evidence Checker" });
    expect(within(removed).getByText("Room 1/B201 is booked for Thursday")).toBeVisible();
    expect(within(removed).getByText("No source for: room booking")).toBeVisible();
  });
});

describe("inbox page", () => {
  const [sseMail, abstractMail, outlineMail] = demoDraft.emails;
  const [abstractIssue, outlineIssue] = demoDraft.issues;
  const confirmName = "Send 2 e-mails and create 1 GitLab issue";
  const editedText = "Hi Anna, a short reminder: your abstract is due Fri 18 Dec.";

  /** Opens one draft's tab, as a person clicks it at the top of the sheet. */
  async function openTab(user: ReturnType<typeof userEvent.setup>, name: string): Promise<void> {
    await user.click(await screen.findByRole("tab", { name }));
  }

  /** The demo on stage: approve the first e-mail, edit the second, reject the third. */
  async function decideLikeTheDemo(user: ReturnType<typeof userEvent.setup>): Promise<void> {
    await openTab(user, "E-mail to Jonas Becker and Lena Schmidt");
    const sse = screen.getByRole("article", { name: sseMail.subject });
    await user.click(within(sse).getByRole("button", { name: "Approve" }));

    await openTab(user, "E-mail to Anna Müller");
    const abstract = screen.getByRole("article", { name: abstractMail.subject });
    await user.click(within(abstract).getByRole("button", { name: "Edit first" }));
    const text = within(abstract).getByRole("textbox", { name: "E-mail text" });
    await user.clear(text);
    await user.type(text, editedText);
    await user.click(within(abstract).getByRole("button", { name: "Save and approve" }));

    await openTab(user, "E-mail to Khushal Senghani");
    const outline = screen.getByRole("article", { name: outlineMail.subject });
    await user.click(within(outline).getByRole("button", { name: "Reject" }));

    await openTab(user, "GitLab issue: Send the abstract draft…");
    const issue = screen.getByRole("article", { name: abstractIssue.title });
    await user.click(within(issue).getByRole("button", { name: "Approve" }));
    await openTab(user, "GitLab issue: Propose a new outline…");
    const skipped = screen.getByRole("article", { name: outlineIssue.title });
    await user.click(within(skipped).getByRole("button", { name: "Reject" }));
  }

  function subjectsIn(listName: string): (string | null)[] {
    return within(screen.getByRole("list", { name: listName }))
      .getAllByRole("listitem")
      .map((li) => li.textContent);
  }

  it("confirm dialog appears before submit", async () => {
    const user = userEvent.setup();
    render(<InboxPage />);

    await decideLikeTheDemo(user);
    await user.click(screen.getByRole("button", { name: "Review and send" }));

    const dialog = screen.getByRole("alertdialog", { name: `${confirmName}?` });
    expect(submitDecision).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: confirmName }));
    expect(submitDecision).toHaveBeenCalledWith("run-demo-001", [
      { id: "e1", decision: "approve" },
      { id: "e2", decision: "edit", text: editedText },
      { id: "e3", decision: "reject" },
      { id: "i1", decision: "approve" },
      { id: "i2", decision: "reject" },
    ]);
  });

  it("the confirm dialog keeps keyboard focus inside and starts on the safe choice", async () => {
    const user = userEvent.setup();
    render(<InboxPage />);

    await decideLikeTheDemo(user);
    await user.click(screen.getByRole("button", { name: "Review and send" }));
    const dialog = screen.getByRole("alertdialog", { name: `${confirmName}?` });
    const back = within(dialog).getByRole("button", { name: "Go back" });
    const send = within(dialog).getByRole("button", { name: confirmName });

    expect(back).toHaveFocus();
    await user.tab();
    expect(send).toHaveFocus();
    await user.tab();
    expect(back).toHaveFocus();
    await user.tab({ shift: true });
    expect(send).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(submitDecision).not.toHaveBeenCalled();
  });

  it("reject never sends, and the success state lists exactly what was approved", async () => {
    const user = userEvent.setup();
    render(<InboxPage />);

    await decideLikeTheDemo(user);
    await user.click(screen.getByRole("button", { name: "Review and send" }));
    const dialog = screen.getByRole("alertdialog", { name: `${confirmName}?` });
    expect(within(dialog).getByText(`Rejected: ${outlineMail.subject}, ${outlineIssue.title}`)).toBeVisible();
    await user.click(within(dialog).getByRole("button", { name: confirmName }));

    await screen.findByRole("heading", { name: "Done. 2 e-mails and 1 GitLab issue approved." });
    expect(subjectsIn("Approved")).toEqual([sseMail.subject, abstractMail.subject, abstractIssue.title]);
    expect(subjectsIn("Rejected · nothing leaves Kyudo")).toEqual([outlineMail.subject, outlineIssue.title]);
  });

  it("opens on the agenda, and each e-mail and GitLab issue has its own tab", async () => {
    const user = userEvent.setup();
    render(<InboxPage />);

    expect(await screen.findByRole("tab", { name: "Agenda" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getAllByRole("tab")).toHaveLength(6);
    expect(screen.queryByRole("article")).not.toBeInTheDocument();

    await openTab(user, "GitLab issue: Send the abstract draft…");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("New GitLab issue · due Wed 16 Dec");
    expect(screen.getByRole("button", { name: "Review and send" })).toBeDisabled();
  });

  it("the arrow keys move between the tabs", async () => {
    const user = userEvent.setup();
    render(<InboxPage />);

    await user.click(await screen.findByRole("tab", { name: "Agenda" }));
    await user.keyboard("{ArrowRight}");
    const next = screen.getByRole("tab", { name: "E-mail to Jonas Becker and Lena Schmidt" });
    expect(next).toHaveFocus();
    expect(next).toHaveAttribute("aria-selected", "true");
  });

  it("the agenda reads as numbered lines, and the chosen line says why it is there", async () => {
    const user = userEvent.setup();
    render(<InboxPage />);

    // On a phone no line is chosen at first: each line shows its sources beneath, as on the board.
    const agenda = await screen.findByRole("list", { name: "Agenda" });
    const [first, second] = demoDraft.agenda;
    expect(within(agenda).getByRole("button", { name: first.text })).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByRole("region", { name: "Why is this here?" })).not.toBeInTheDocument();
    expect((await within(agenda).findAllByText("GitLab #14")).length).toBeGreaterThan(0);
    expect(agenda.querySelector("sup")).toBeNull();

    await user.click(within(agenda).getByRole("button", { name: second.text }));
    expect(within(agenda).getByRole("button", { name: second.text })).toHaveAttribute("aria-pressed", "true");
    const why = await screen.findByRole("region", { name: "Why is this here?" });
    expect(within(why).getByText("Found by")).toBeVisible();
    expect(within(why).getByRole("meter", { name: /^How sure/ })).toBeVisible();
    expect(within(why).getByRole("link", { name: "See it in the shared memory" })).toHaveAttribute(
      "href",
      "/memory/run-demo-001",
    );
  });

  it("the source names open the originals behind a line", async () => {
    const user = userEvent.setup();
    render(<InboxPage />);

    const sse = demoDraft.agenda[0];
    await user.click(await screen.findByRole("button", { name: sse.text }));
    const why = await screen.findByRole("region", { name: "Why is this here?" });
    await user.click(within(why).getByRole("button", { name: "GitLab #14; Minutes Thu 10 Dec" }));

    const panel = await screen.findByRole("dialog", { name: `Why? ${sse.text}` });
    expect(within(panel).getByRole("link", { name: "Open original: GitLab #14 (opens in a new tab)" })).toBeVisible();
    expect(
      within(panel).getByRole("link", { name: "Open original: Minutes Thu 10 Dec (opens in a new tab)" }),
    ).toBeVisible();

    await user.click(within(panel).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows the line the Evidence Checker took out, struck through, with no source", async () => {
    render(<InboxPage />);

    const removed = await screen.findByRole("list", { name: "Taken out by the Evidence Checker" });
    expect(within(removed).getByText("Room 1/B201 is booked for Thursday")).toBeVisible();
    expect(within(removed).getByText("No source")).toBeVisible();
    // The phone says it on one line under the struck text, as on the board.
    expect(within(removed).getByText("Taken out: no source")).toBeInTheDocument();
  });

  it("opens the draft the inbox pointed to", async () => {
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams("item=e2") as never);
    render(<InboxPage />);

    expect(await screen.findByRole("tab", { name: "E-mail to Anna Müller" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("article", { name: abstractMail.subject })).toBeVisible();
  });
});
