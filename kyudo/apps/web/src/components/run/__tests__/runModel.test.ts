import { describe, expect, it } from "vitest";
import { jobGlance, laneSpan, notebookSteps, runModel, runStatusLine, windowSpans } from "@/components/run/runModel";
import type { RunEvent } from "@/lib/contracts";
import { demoRunEvents, demoRunEventsWithError } from "@/mocks/runEvents";
import { demoPlan } from "@/mocks/runs";

/** The demo run up to and including the first moment this agent is done. */
function untilDone(agent: RunEvent["agent"]): RunEvent[] {
  return demoRunEvents.slice(0, demoRunEvents.findIndex((e) => e.agent === agent && e.status === "done") + 1);
}

describe("the run model", () => {
  it("waits with one reading job per collecting agent of the plan before anything happens", () => {
    const model = runModel([], demoPlan);
    expect(model.phase).toBe("plan");
    expect(model.jobs.map((job) => [job.agent, job.status])).toEqual([
      ["project", "waiting"],
      ["research", "waiting"],
      ["teaching", "waiting"],
      ["student", "waiting"],
    ]);
    expect(model.then.map((row) => [row.key, row.status, row.text])).toEqual([
      ["meeting", "waiting", "Waits for the facts"],
      ["communication", "waiting", "Waits for the agenda"],
      ["issues", "waiting", "Waits for the agenda"],
      ["evidence", "waiting", "Waits for the drafts"],
    ]);
    expect(model.facts).toBe(0);
  });

  it("fills each reading job with its steps and numbered facts while the agents read", () => {
    const model = runModel(untilDone("teaching"), demoPlan);
    expect(model.phase).toBe("collect");
    const teaching = model.jobs.find((job) => job.agent === "teaching");
    expect(teaching).toMatchObject({
      status: "done",
      facts: 1,
      start: "2026-12-14T09:30:05+01:00",
      end: "2026-12-14T09:30:07+01:00",
      summary: "Teaching found 1 deadline: sheet 7 due Wed 16 Dec",
    });
    expect(teaching?.log).toEqual([
      { kind: "act", at: "2026-12-14T09:30:05+01:00", text: "Teaching is reading the course calendar" },
      {
        kind: "fact",
        at: "2026-12-14T09:30:07+01:00",
        number: 1,
        title: "Sheet 7 due Wed 16 Dec",
        source: "Course calendar",
      },
    ]);
    expect(model.jobs.find((job) => job.agent === "research")?.status).toBe("working");
    expect(model.facts).toBe(1);
  });

  it("numbers every kept fact once, in the order the shared memory got it", () => {
    const model = runModel(demoRunEvents, demoPlan);
    const numbers = model.jobs.flatMap((job) =>
      job.log.flatMap((line) => (line.kind === "fact" ? [[job.agent, line.number]] : [])),
    );
    expect(numbers).toEqual([
      ["project", 4],
      ["project", 5],
      ["project", 6],
      ["project", 7],
      ["research", 8],
      ["research", 9],
      ["teaching", 1],
      ["student", 2],
      ["student", 3],
    ]);
    // The three action items Meeting read from the minutes are facts 10 to 12.
    expect(model.facts).toBe(12);
  });

  it("follows Meeting, Communication, the GitLab issues and the Evidence Checker after the reading", () => {
    const reading = runModel(demoRunEvents.slice(0, untilDone("research").length + 2), demoPlan);
    expect(reading.phase).toBe("write");
    expect(reading.then[0]).toMatchObject({
      key: "meeting",
      status: "working",
      text: "Meeting is reading the minutes of Thu 10 Dec",
    });

    const model = runModel(demoRunEvents, demoPlan);
    expect(model.phase).toBe("ready");
    expect(model.then.map((row) => [row.key, row.status, row.text])).toEqual([
      ["meeting", "done", "Meeting wrote an agenda with 5 items"],
      ["communication", "done", "Communication drafted 3 e-mails"],
      ["issues", "done", "Project proposes 2 GitLab issues for action items nobody tracks yet"],
      ["evidence", "done", "Evidence Checker removed 1 item without a source"],
    ]);
    expect(model.removed).toBe(1);
    // Project's later message about issues does not change its reading job.
    expect(model.jobs.find((job) => job.agent === "project")?.summary).toBe(
      "Project found 4 open items, 1 flagged as suspicious",
    );
  });

  it("says there is nothing new for GitLab when the checker starts without an issue proposal", () => {
    const withoutIssues = demoRunEvents.filter((e) => !e.message.startsWith("Project proposes"));
    const row = runModel(withoutIssues, demoPlan).then.find((r) => r.key === "issues");
    expect(row).toMatchObject({ status: "done", text: "Nothing new for GitLab" });
  });

  it("has no GitLab row when the plan has no Project job", () => {
    const plan = { ...demoPlan, tasks: demoPlan.tasks.filter((task) => task.agent !== "project") };
    expect(runModel([], plan).then.map((row) => row.key)).toEqual(["meeting", "communication", "evidence"]);
  });

  it("keeps a stopped agent stopped with its reason while the others go on", () => {
    const model = runModel(demoRunEventsWithError, demoPlan);
    expect(model.jobs.find((job) => job.agent === "research")).toMatchObject({
      status: "error",
      summary: "Research could not reach arXiv – the other agents continue",
      facts: 0,
    });
    expect(model.phase).toBe("ready");
    expect(model.facts).toBe(10);
  });

  it("stops the whole run when the Coordinator breaks off", () => {
    const brokenOff: RunEvent = { ...demoRunEvents[0], status: "error", message: "Kyudo stopped this run." };
    const model = runModel([...demoRunEvents.slice(0, 5), brokenOff], demoPlan);
    expect(model.phase).toBe("stopped");
    expect(model.coordinator).toEqual({ status: "error", message: "Kyudo stopped this run." });
  });

  it("puts every lane on one time axis, from the first start to the last end", () => {
    const model = runModel(untilDone("research"), demoPlan);
    expect(model.axis).toEqual({ from: "2026-12-14T09:30:05+01:00", to: "2026-12-14T09:30:14+01:00" });
    const teaching = model.jobs.find((job) => job.agent === "teaching");
    const span = teaching && model.axis ? laneSpan(teaching, model.axis) : null;
    expect(span?.x).toBe(0);
    expect(span?.width).toBeCloseTo(2 / 9);
    expect(runModel([], demoPlan).axis).toBeNull();
  });
});

describe("the run's status line", () => {
  it("says in one sentence what is happening now", () => {
    expect(runStatusLine(runModel([], demoPlan), "running")).toBe("The Coordinator is planning the work.");
    expect(runStatusLine(runModel(untilDone("teaching"), demoPlan), "running")).toBe(
      "3 agents are reading at the same time.",
    );
    expect(runStatusLine(runModel(untilDone("project"), demoPlan), "running")).toBe("Research is still reading.");
    const writing = demoRunEvents.slice(
      0,
      demoRunEvents.findIndex((e) => e.message.startsWith("Meeting is writing")) + 1,
    );
    expect(runStatusLine(runModel(writing, demoPlan), "running")).toBe("Meeting is writing the agenda.");
    expect(runStatusLine(runModel(demoRunEvents.slice(0, -1), demoPlan), "running")).toBe(
      "The Evidence Checker is checking every line.",
    );
  });

  it("claims nothing about the sources of a saved run it saw no events for", () => {
    expect(runStatusLine(runModel([], demoPlan), "awaiting_approval")).toBe("Ready for you. Review the draft.");
  });

  it("tells the person when it is their turn, and how many lines were taken out", () => {
    expect(runStatusLine(runModel(demoRunEvents, demoPlan), "awaiting_approval")).toBe(
      "Ready for you. One line had no source and was taken out.",
    );
    const clean = demoRunEvents.map((e) =>
      e.agent === "evidence" && e.status === "done" ? { ...e, finding_count: 0 } : e,
    );
    expect(runStatusLine(runModel(clean, demoPlan), "awaiting_approval")).toBe(
      "Ready for you. Every line has a source.",
    );
    expect(runStatusLine(runModel([], demoPlan), "done")).toBe("Approved and sent.");
    expect(runStatusLine(runModel([], demoPlan), "failed")).toBe("This run stopped.");
  });
});

describe("the reading windows", () => {
  it("fills two rows of a six-column grid", () => {
    expect(windowSpans(1)).toEqual([6]);
    expect(windowSpans(2)).toEqual([3, 3]);
    expect(windowSpans(3)).toEqual([2, 2, 2]);
    expect(windowSpans(4)).toEqual([3, 3, 3, 3]);
    expect(windowSpans(5)).toEqual([2, 2, 2, 3, 3]);
    expect(windowSpans(6)).toEqual([2, 2, 2, 2, 2, 2]);
  });
});

describe("the five steps", () => {
  const states = (events: RunEvent[], state: Parameters<typeof notebookSteps>[1]) =>
    notebookSteps(runModel(events, demoPlan), state).map((step) => step.state);

  it("marks the step the run is in as live and the ones before as done", () => {
    expect(notebookSteps(runModel([], demoPlan), "running").map((step) => step.title)).toEqual([
      "Plan",
      "Collect",
      "Write",
      "Check",
      "Approve",
    ]);
    expect(states([], "running")).toEqual(["live", "next", "next", "next", "next"]);
    expect(states(untilDone("teaching"), "running")).toEqual(["done", "live", "next", "next", "next"]);
    expect(states(demoRunEvents.slice(0, -1), "running")).toEqual(["done", "done", "done", "live", "next"]);
    expect(states(demoRunEvents, "awaiting_approval")).toEqual(["done", "done", "done", "done", "live"]);
    expect(states(demoRunEvents, "done")).toEqual(["done", "done", "done", "done", "done"]);
  });

  it("shows where a run stopped", () => {
    const brokenOff: RunEvent = { ...demoRunEvents[0], status: "error", message: "Kyudo stopped this run." };
    expect(states([...demoRunEvents.slice(0, 5), brokenOff], "failed")).toEqual([
      "done",
      "stopped",
      "next",
      "next",
      "next",
    ]);
  });

  it("treats a saved run without live events by its saved state", () => {
    expect(states([], "awaiting_approval")).toEqual(["done", "done", "done", "done", "live"]);
  });
});

describe("an agent at a glance, for its card on a phone", () => {
  it("says what a working agent is doing now and shows the newest fact it kept", () => {
    const model = runModel(demoRunEvents, demoPlan);
    const project = model.jobs.find((job) => job.agent === "project");
    if (!project) throw new Error("the demo plan has a Project job");
    const working = { ...project, status: "working" as const, summary: null };
    const glance = jobGlance(working);

    const acts = working.log.filter((line) => line.kind === "act");
    const facts = working.log.filter((line) => line.kind === "fact");
    expect(glance.now).toBe(acts.at(-1)?.text);
    expect(glance.fact).toEqual(facts.at(-1));
  });

  it("gives its last word once done", () => {
    const student = runModel(untilDone("student"), demoPlan).jobs.find((job) => job.agent === "student");
    if (!student) throw new Error("the demo plan has a Student job");
    expect(jobGlance(student).now).toBe(student.summary);
  });

  it("leaves the reason of a stopped agent to its own line, and says nothing before it starts", () => {
    const research = runModel(demoRunEventsWithError, demoPlan).jobs.find((job) => job.agent === "research");
    if (!research) throw new Error("the demo plan has a Research job");
    expect(jobGlance(research).now).toBeNull();
    expect(jobGlance({ ...research, status: "waiting", log: [], summary: null })).toEqual({ now: null, fact: null });
  });
});
