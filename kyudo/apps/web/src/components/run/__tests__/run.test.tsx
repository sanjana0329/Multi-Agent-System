import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import RunPage from "@/app/run/[id]/page";
import { AgentCard } from "@/components/run/AgentCard";
import { PlanSummary } from "@/components/run/PlanSummary";
import type * as ApiModule from "@/lib/api";
import { RunTimeline } from "@/components/run/RunTimeline";
import type { RunDetail, RunEvent } from "@/lib/contracts";
import type { RunEventsState } from "@/lib/hooks/useRunEvents";
import { demoRunEvents, demoRunEventsWithError } from "@/mocks/runEvents";
import { demoPlan, demoRuns } from "@/mocks/runs";

// The page reads its run id from the URL and its live events from the shared hook;
// tests set both directly instead of waiting for the replay.
const route = vi.hoisted(() => ({ id: "run-demo-001" }));
const stream = vi.hoisted(() => ({ value: { events: [], status: "connecting", error: null } as RunEventsState }));
vi.mock("next/navigation", () => ({ useParams: () => ({ id: route.id }) }));
vi.mock("@/lib/hooks/useRunEvents", () => ({ useRunEvents: () => stream.value }));
// Some tests answer getRun themselves (e.g. a run whose plan is not stored yet); the rest use the mocks.
const runAnswers = vi.hoisted(() => ({ queue: [] as RunDetail[] }));
vi.mock("@/lib/api", async (original) => {
  const api = await original<typeof ApiModule>();
  return {
    ...api,
    getRun: (runId: string) => {
      const next = runAnswers.queue.shift();
      return next ? Promise.resolve(next) : api.getRun(runId);
    },
  };
});
vi.mock("@/lib/hooks/useRunGraph", async () => {
  const { demoGraphElements } = await import("@/mocks/graphElements");
  return { useRunGraph: () => ({ elements: demoGraphElements, status: "ready", error: null }) };
});
vi.mock("react-cytoscapejs", () => ({ default: () => null }));
vi.mock("@/lib/hooks/useLlmPanel", async () => {
  const { demoLlmPanel } = await import("@/mocks/llmPanel");
  return { useLlmPanel: () => ({ panel: demoLlmPanel, status: "ready", error: null }) };
});

function event(agent: RunEvent["agent"], status: RunEvent["status"], message: string, time: string): RunEvent {
  return { run_id: "run-demo-001", agent, status, message, finding_count: 0, at: `2026-12-14T${time}+01:00` };
}

function card(name: string): HTMLElement {
  return screen.getByRole("article", { name });
}

describe("agent card", () => {
  it("shows a waiting agent quietly, without a finding count", () => {
    render(<AgentCard agent="communication" status="waiting" findingCount={0} />);
    const communication = card("Communication");
    expect(within(communication).getByText("Waiting")).toBeInTheDocument();
    expect(within(communication).queryByText(/finding/)).not.toBeInTheDocument();
  });

  it("shows what a working agent is doing right now", () => {
    render(<AgentCard agent="research" status="working" findingCount={0} message="Research is searching arXiv" />);
    const research = card("Research");
    expect(within(research).getByText("Working")).toBeInTheDocument();
    expect(within(research).getByText("Research is searching arXiv")).toBeInTheDocument();
  });

  it("shows a finished agent's finding count, top finding and summary", () => {
    render(
      <AgentCard
        agent="project"
        status="done"
        findingCount={4}
        headline="#14 Fix SSE reconnect"
        message="Project found 4 open items, 1 flagged as suspicious"
      />,
    );
    const project = card("Project");
    expect(within(project).getByText("Done")).toBeInTheDocument();
    expect(within(project).getByText("4 findings")).toBeInTheDocument();
    expect(within(project).getByText("#14 Fix SSE reconnect")).toBeInTheDocument();
    expect(within(project).getByText("Project found 4 open items, 1 flagged as suspicious")).toBeInTheDocument();
  });

  it("says 1 finding, not 1 findings", () => {
    render(<AgentCard agent="teaching" status="done" findingCount={1} />);
    expect(within(card("Teaching")).getByText("1 finding")).toBeInTheDocument();
  });

  it("does not call removed items or drafted e-mails findings", () => {
    render(
      <>
        <AgentCard
          agent="evidence"
          status="done"
          findingCount={1}
          message="Evidence Checker removed 1 item without a source"
        />
        <AgentCard agent="communication" status="done" findingCount={2} message="Communication drafted 2 e-mails" />
      </>,
    );
    const evidence = card("Evidence Checker");
    expect(within(evidence).getByText("Evidence Checker removed 1 item without a source")).toBeInTheDocument();
    expect(within(evidence).queryByText(/finding/)).not.toBeInTheDocument();
    expect(within(card("Communication")).queryByText(/finding/)).not.toBeInTheDocument();
  });

  it("shows a stopped agent with its short reason", () => {
    render(
      <AgentCard
        agent="research"
        status="error"
        findingCount={0}
        message="Research could not reach arXiv – the other agents continue"
      />,
    );
    const research = card("Research");
    expect(within(research).getByText("Stopped")).toBeInTheDocument();
    expect(
      within(research).getByText("Research could not reach arXiv – the other agents continue"),
    ).toBeInTheDocument();
  });
});

describe("the plan", () => {
  function job(instruction: string): HTMLElement {
    const row = screen.getByText(instruction).closest("li");
    if (!row) throw new Error(`No job "${instruction}"`);
    return row;
  }

  it("ticks a job off once its agent is done and names the agent doing each job", () => {
    render(<PlanSummary plan={demoPlan} progress={{ project: "done", research: "working" }} />);

    expect(job("Find open GitLab work that matters for Thursday")).toHaveTextContent(
      "Find open GitLab work that matters for Thursday, done",
    );
    expect(job("Look for new papers on provenance and knowledge graphs")).toHaveTextContent(
      "Look for new papers on provenance and knowledge graphs, in progress",
    );
    expect(job("Check course deadlines this week")).toHaveTextContent("Check course deadlines this week, not started");
    expect(within(job("Look for new papers on provenance and knowledge graphs")).getByText("Research")).toBeVisible();
  });

  it("shows the plan as it was made when there is no progress yet", () => {
    render(<PlanSummary plan={demoPlan} />);

    expect(job("Check thesis milestones this week")).toHaveTextContent(
      "Check thesis milestones this week, not started",
    );
    expect(within(job("Check thesis milestones this week")).getByText("Student")).toBeVisible();
  });
});

describe("run timeline", () => {
  it("lists what happened in time order with the time since the start, even when events arrive out of order", () => {
    render(
      <RunTimeline
        events={[
          event("research", "done", "Research found 2 new papers", "09:30:14"),
          event("coordinator", "working", "Coordinator is planning the goal", "09:30:01"),
          event("teaching", "done", "Teaching found 1 deadline: sheet 7 due Wed 16 Dec", "09:30:07"),
        ]}
      />,
    );
    const items = within(screen.getByRole("list", { name: "What happened" })).getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "0:00Coordinator is planning the goal",
      "0:06Teaching found 1 deadline: sheet 7 due Wed 16 Dec",
      "0:13Research found 2 new papers",
    ]);
  });

  it("links an event to what it did, e.g. the GitLab issue it created", () => {
    const issueUrl = "https://gitlab.example.org/vsr-demo/kyudo-demo/-/issues/31";
    const created = event("project", "done", "Project created GitLab issue #31: Send the abstract draft", "09:31:02");
    render(<RunTimeline events={[{ ...created, link: issueUrl }]} />);

    const link = screen.getByRole("link", {
      name: "Project created GitLab issue #31: Send the abstract draft (opens in a new tab)",
    });
    expect(link).toHaveAttribute("href", issueUrl);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("never links an event to anything but a web address", () => {
    const sneaky = event("project", "done", "Project created GitLab issue #31", "09:31:02");
    render(<RunTimeline events={[{ ...sneaky, link: "javascript:alert(1)" }]} />);

    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText("Project created GitLab issue #31")).toBeVisible();
  });
});

describe("run page", () => {
  beforeEach(() => {
    route.id = "run-demo-001";
    stream.value = { events: [], status: "connecting", error: null };
    runAnswers.queue.length = 0;
  });

  it("keeps every other agent visible and finished when one agent stops with an error", async () => {
    stream.value = { events: demoRunEventsWithError, status: "done", error: null };
    render(<RunPage />);

    const research = await screen.findByRole("article", { name: "Research" });
    expect(within(research).getByText("Stopped")).toBeInTheDocument();
    expect(
      within(research).getByText("Research could not reach arXiv – the other agents continue"),
    ).toBeInTheDocument();
    for (const name of ["Project", "Teaching", "Student", "Meeting", "Communication", "Evidence Checker"]) {
      expect(within(screen.getByRole("article", { name })).getByText("Done")).toBeInTheDocument();
    }
  });

  it("offers 'Review the draft' only once the Evidence Checker is done and the run waits for approval", async () => {
    // Mid-run: agents still at work, nothing to review yet.
    stream.value = { events: demoRunEvents.slice(0, 10), status: "live", error: null };
    const { rerender } = render(<RunPage />);
    await screen.findByRole("heading", {
      level: 1,
      name: "Review all open tasks and deadlines before the winter break",
    });
    expect(screen.getByRole("status")).toHaveTextContent("3 agents are reading at the same time.");
    expect(screen.queryByRole("link", { name: "Review the draft" })).not.toBeInTheDocument();

    // Every event in: the run pauses for the human.
    stream.value = { events: demoRunEvents, status: "done", error: null };
    rerender(<RunPage />);
    expect(await screen.findByRole("link", { name: "Review the draft" })).toHaveAttribute(
      "href",
      "/inbox/run-demo-001",
    );
    expect(screen.getByRole("status")).toHaveTextContent("Ready for you. One line had no source and was taken out.");
  });

  it("still offers the review for a run saved as waiting for approval when live updates stop", async () => {
    stream.value = {
      events: [],
      status: "error",
      error: "Live updates stopped. Reload the page to see the latest state.",
    };
    render(<RunPage />);
    expect(await screen.findByRole("link", { name: "Review the draft" })).toHaveAttribute(
      "href",
      "/inbox/run-demo-001",
    );
    expect(screen.getByRole("status")).toHaveTextContent("Ready for you. Review the draft.");
  });

  it("shows the plan once the Coordinator is done, even if the page opened before the plan existed", async () => {
    const run = demoRuns[0];
    runAnswers.queue.push({ run: { ...run, status: "running" }, plan: null }, { run, plan: demoPlan });
    // The agents are still reading: each window shows the job the Coordinator gave it.
    stream.value = { events: demoRunEvents.slice(0, 6), status: "live", error: null };
    render(<RunPage />);

    expect(await screen.findByText(demoPlan.tasks[0].instruction, {}, { timeout: 3000 })).toBeVisible();
    expect(screen.getByRole("article", { name: "Coordinator" })).toHaveTextContent("Planned 6 jobs");
  });

  it("offers no review for a run that is already finished", async () => {
    route.id = "run-demo-000";
    stream.value = { events: demoRunEvents, status: "done", error: null };
    render(<RunPage />);
    await screen.findByRole("heading", { level: 1, name: "Which new papers on provenance appeared this month?" });
    expect(screen.getByRole("status")).toHaveTextContent("Approved and sent.");
    expect(screen.queryByRole("link", { name: "Review the draft" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See what was sent" })).toHaveAttribute("href", "/inbox/run-demo-000");
  });

  it("shows behind the scenes which agent asked the LLM and which server answered", async () => {
    stream.value = { events: demoRunEvents, status: "live", error: null };
    render(<RunPage />);

    const panel = await screen.findByRole("region", { name: "Behind the scenes" });
    const calls = within(panel).getAllByRole("listitem");
    expect(calls.map((call) => within(call).getByText(/^(Planning|Writing|Drafting)/).textContent)).toEqual([
      "Planning the goal",
      "Writing the agenda",
      "Drafting the e-mails",
    ]);
    expect(within(panel).getByText("(4 of 10 this minute)")).toBeVisible();
  });

  it("counts the facts in the shared memory as they are kept and links to the whole memory", async () => {
    stream.value = { events: demoRunEvents.slice(0, 8), status: "live", error: null };
    const { rerender } = render(<RunPage />);
    expect((await screen.findAllByText("Shared memory: 1 fact"))[0]).toBeVisible();

    stream.value = { events: demoRunEvents, status: "live", error: null };
    rerender(<RunPage />);
    expect(screen.getAllByText("Shared memory: 12 facts")[0]).toBeVisible();
    expect(screen.getByRole("link", { name: "Open shared memory" })).toHaveAttribute("href", "/memory/run-demo-001");
    // On a phone the count is the door itself, in a bar at the bottom, as on the board.
    expect(screen.getByRole("link", { name: "Shared memory: 12 facts" })).toHaveAttribute(
      "href",
      "/memory/run-demo-001",
    );
  });
});
