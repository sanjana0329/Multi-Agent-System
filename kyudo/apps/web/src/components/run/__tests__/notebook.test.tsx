import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgentDetail } from "@/components/run/AgentDetail";
import { RunNotebook, agendaTitle } from "@/components/run/RunNotebook";
import { RunRail } from "@/components/run/RunRail";
import { runModel } from "@/components/run/runModel";
import { demoLlmPanel } from "@/mocks/llmPanel";
import { demoRunEvents, demoRunEventsWithError } from "@/mocks/runEvents";
import { demoPlan } from "@/mocks/runs";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/run/run-demo-001" }));

/** The events up to and including the agent's own "done". */
function untilDone(agent: string) {
  return demoRunEvents.slice(0, demoRunEvents.findIndex((e) => e.agent === agent && e.status === "done") + 1);
}

describe("the agents rail", () => {
  it("shows each reading agent's state and its fact count, and opens its window on click", async () => {
    const onOpen = vi.fn();
    const model = runModel(untilDone("student"), demoPlan);
    render(<RunRail model={model} plannedJobs={6} planCalls={1} open={null} onOpen={onOpen} />);

    const rail = screen.getByRole("region", { name: "Agents" });
    expect(within(rail).getByRole("article", { name: "Student" })).toHaveTextContent("Done, 2 facts");
    expect(within(rail).getByRole("article", { name: "Project" })).toHaveTextContent("Working");
    expect(within(rail).getByRole("article", { name: "Meeting" })).toHaveTextContent("Waits for the facts");

    await userEvent.click(within(rail).getByRole("button", { name: "Student agent" }));
    expect(onOpen).toHaveBeenCalledWith("student");
    expect(within(rail).getByRole("heading", { name: /Meeting agent/ })).toBeInTheDocument();
  });

  it("names a stopped agent and its reason, while the others carry on", () => {
    const model = runModel(demoRunEventsWithError, demoPlan);
    render(<RunRail model={model} plannedJobs={6} planCalls={1} open={null} onOpen={vi.fn()} />);

    const research = screen.getByRole("article", { name: "Research" });
    expect(within(research).getByText("Stopped")).toBeInTheDocument();
    expect(within(research).getByText("Research could not reach arXiv – the other agents continue")).toBeVisible();
    expect(within(screen.getByRole("article", { name: "Project" })).getByText("Done")).toBeInTheDocument();
  });
});

describe("an agent's window opened wide", () => {
  it("says what a finished agent did when it reported no steps, never that it has not started", () => {
    const model = runModel(demoRunEvents, demoPlan);
    const student = model.jobs.find((job) => job.agent === "student");
    if (!student) throw new Error("No student job in the demo run");
    const quiet = { ...student, log: student.log.filter((line) => line.kind === "fact") };
    render(<AgentDetail runId="run-demo-001" job={quiet} task={null} calls={[]} memoryFacts={[]} onClose={vi.fn()} />);

    const dialog = screen.getByRole("dialog", { name: "Student" });
    expect(within(dialog).queryByText("It starts once the Coordinator has made the plan.")).not.toBeInTheDocument();
    if (!student.summary) throw new Error("The demo student job has no summary");
    expect(within(dialog).getByText(student.summary)).toBeVisible();
  });

  it("shows what the Coordinator asked, what it kept, that no language model was used, and closes on Esc", async () => {
    const onClose = vi.fn();
    const model = runModel(demoRunEvents, demoPlan);
    const student = model.jobs.find((job) => job.agent === "student");
    if (!student) throw new Error("No student job in the demo run");
    render(
      <AgentDetail
        runId="run-demo-001"
        job={student}
        task={demoPlan.tasks.find((task) => task.agent === "student") ?? null}
        calls={[]}
        memoryFacts={[]}
        onClose={onClose}
      />,
    );

    const dialog = screen.getByRole("dialog", { name: "Student" });
    expect(within(dialog).getByText("Abstract due Fri 18 Dec")).toBeVisible();
    expect(within(dialog).getByText("Not used for this job. Reading and sorting are plain code.")).toBeVisible();
    expect(within(dialog).getByRole("button", { name: "Close" })).toHaveFocus();

    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
  });

  it("shows the request that left Kyudo for a job that asked the language model, names hidden", () => {
    const model = runModel(demoRunEvents, demoPlan);
    const meetingCalls = demoLlmPanel.calls.filter((call) => call.agent === "meeting");
    const research = model.jobs[0];
    render(
      <AgentDetail
        runId="run-demo-001"
        job={research}
        task={null}
        calls={meetingCalls}
        memoryFacts={[]}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText(/^Writing the agenda/)).toBeVisible();
  });
});

describe("the notebook", () => {
  // Someone who prefers less motion sees the written notebook at once, without the writing animation.
  beforeEach(() => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduce"), media: query }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("dates the agenda a week after the minutes the Meeting agent read", () => {
    expect(agendaTitle(demoPlan)).toBe("Agenda for Thu 17 Dec");
    expect(agendaTitle(null)).toBe("Agenda for the next meeting");
  });

  it("writes the agenda with its sources, keeps the line without a source struck through, and leads to the review", async () => {
    render(<RunNotebook runId="run-demo-001" plan={demoPlan} ready approved={false} writing="" />);

    const lines = await screen.findByRole("list", { name: "Agenda lines" });
    expect(within(lines).getAllByRole("listitem")).toHaveLength(6);
    expect(lines.querySelector("sup")).toBeNull();
    expect(within(lines).getByText(/Taken out:/).parentElement).toHaveTextContent("Room 1/B201 is booked for Thursday");
    expect(within(lines).getByText("No source was found for this line.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Review the draft" })).toHaveAttribute("href", "/inbox/run-demo-001");
    expect(screen.getByText("Nothing is sent until you approve.")).toBeVisible();
  });

  it("says so when a draft has no agenda lines, and keeps the margin rule unbroken", async () => {
    const { container } = render(<RunNotebook runId="run-demo-000" plan={null} ready approved writing="" />);
    expect(await screen.findByText("No agenda lines in this draft.")).toBeVisible();
    expect(screen.queryByRole("list", { name: "Agenda lines" })).not.toBeInTheDocument();
    expect(container.querySelectorAll("[aria-hidden='true'].border-l").length).toBeGreaterThan(0);
  });

  it("shows ruled lines and what is being written until the draft is ready", () => {
    render(
      <RunNotebook
        runId="run-demo-001"
        plan={demoPlan}
        ready={false}
        approved={false}
        writing="Meeting is writing the agenda."
      />,
    );
    expect(screen.getByText("Meeting is writing the agenda.")).toBeVisible();
    expect(screen.queryByRole("link", { name: "Review the draft" })).not.toBeInTheDocument();
  });

  it("lists the facts being read while the agenda is written, instead of empty lines", () => {
    render(
      <RunNotebook
        runId="run-demo-001"
        plan={demoPlan}
        ready={false}
        approved={false}
        writing="Meeting is writing the agenda."
        reading={[
          {
            kind: "fact",
            at: "2026-12-14T09:13:10+01:00",
            number: 2,
            title: "Exercise sheet 7 is due Wed 16 Dec",
            source: "course.yaml",
          },
          {
            kind: "fact",
            at: "2026-12-14T09:13:09+01:00",
            number: 1,
            title: "Khushal Senghani's outline is 3 days late",
            source: "theses.yaml",
          },
        ]}
      />,
    );

    const reading = screen.getByRole("list", { name: "Written from these facts in the shared memory" });
    const items = within(reading).getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual([
      expect.stringContaining("Khushal Senghani's outline is 3 days late"),
      expect.stringContaining("Exercise sheet 7 is due Wed 16 Dec"),
    ]);
    expect(within(items[0]).getByText("theses.yaml")).toBeVisible();
  });

  it("moves between the agenda, the e-mails and the GitLab issues with the arrow keys", async () => {
    render(<RunNotebook runId="run-demo-001" plan={demoPlan} ready approved={false} writing="" />);
    await screen.findByRole("list", { name: "Agenda lines" });

    const agenda = screen.getByRole("tab", { name: "Agenda" });
    agenda.focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "E-mails (3)" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("list", { name: "E-mails" })).toBeVisible();

    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "GitLab issues (2)" })).toHaveFocus();
    expect(screen.getByRole("list", { name: "GitLab issues" })).toBeVisible();
  });
});
