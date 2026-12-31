import { describe, expect, it } from "vitest";
import {
  type StepsInput,
  agentHistory,
  callsByAgent,
  countsFindings,
  factsByAgent,
  latestByAgent,
  runStateMark,
  runSteps,
} from "@/components/run/trace";
import type { RunEvent } from "@/lib/contracts";
import { demoGraphElements } from "@/mocks/graphElements";
import { demoLlmPanel } from "@/mocks/llmPanel";
import { demoRunEvents } from "@/mocks/runEvents";
import { demoPlan } from "@/mocks/runs";

function steps(events: RunEvent[], state: StepsInput["state"], plan: StepsInput["plan"] = demoPlan) {
  return runSteps({ state, plan, latest: latestByAgent(events) }).map(({ key, state: s, note }) => [key, s, note]);
}

/** The demo run up to and including the moment this agent is done. */
function untilDone(agent: RunEvent["agent"]): RunEvent[] {
  return demoRunEvents.slice(0, demoRunEvents.findIndex((e) => e.agent === agent && e.status === "done") + 1);
}

describe("the steps of a run", () => {
  it("shows the plan being made while the Coordinator thinks", () => {
    expect(steps(demoRunEvents.slice(0, 1), "running", null)).toEqual([
      ["plan", "active", "Making the plan"],
      ["collect", "next", null],
      ["draft", "next", null],
      ["check", "next", null],
      ["approve", "next", null],
    ]);
  });

  it("counts the agents that are done while they collect", () => {
    expect(steps(untilDone("student"), "running")).toEqual([
      ["plan", "done", "6 jobs"],
      ["collect", "active", "2 of 5 agents done"],
      ["draft", "next", null],
      ["check", "next", null],
      ["approve", "next", null],
    ]);
  });

  it("sums up every step once the run waits for approval", () => {
    expect(steps(demoRunEvents, "awaiting_approval")).toEqual([
      ["plan", "done", "6 jobs"],
      ["collect", "done", "12 facts"],
      ["draft", "done", "3 e-mails"],
      ["check", "done", "1 taken out"],
      ["approve", "yours", "Waiting for you"],
    ]);
  });

  it("marks every step done for a saved run without live updates", () => {
    expect(steps([], "awaiting_approval")).toEqual([
      ["plan", "done", "6 jobs"],
      ["collect", "done", null],
      ["draft", "done", null],
      ["check", "done", null],
      ["approve", "yours", "Waiting for you"],
    ]);
  });

  it("says where a run stopped", () => {
    expect(steps(demoRunEvents.slice(0, 10), "failed")).toEqual([
      ["plan", "done", "6 jobs"],
      ["collect", "stopped", "Stopped here"],
      ["draft", "next", null],
      ["check", "next", null],
      ["approve", "next", null],
    ]);
  });

  it("says when the Evidence Checker took nothing out", () => {
    const clean = demoRunEvents.map((event) =>
      event.agent === "evidence" && event.status === "done" ? { ...event, finding_count: 0 } : event,
    );
    expect(steps(clean, "awaiting_approval")[3]).toEqual(["check", "done", "Nothing taken out"]);
  });
});

describe("an agent's trace", () => {
  it("knows which counts are facts found", () => {
    expect(countsFindings("project")).toBe(true);
    expect(countsFindings("evidence")).toBe(false);
    expect(countsFindings("communication")).toBe(false);
  });

  it("keeps the newest event of each agent", () => {
    expect(latestByAgent(demoRunEvents).get("project")?.message).toBe(
      "Project proposes 2 GitLab issues for action items nobody tracks yet",
    );
  });

  it("lists what an agent said before its newest message", () => {
    expect(agentHistory(demoRunEvents, "project")).toEqual([
      "Project is reading GitLab",
      "Kept #14 Fix SSE reconnect (GitLab #14)",
      "Kept #17 Provenance badge (GitLab #17)",
      "Kept !24 Badge component (GitLab !24)",
      "Kept #21 Room note (GitLab #21)",
      "Project found 4 open items, 1 flagged as suspicious",
    ]);
    expect(agentHistory(demoRunEvents.slice(0, 3), "project")).toEqual([]);
  });

  it("finds each agent's facts with the place they came from", () => {
    const facts = factsByAgent(demoGraphElements);
    expect(facts.get("project")?.map((fact) => fact.label)).toEqual([
      "#14 Fix SSE reconnect",
      "#17 Provenance badge",
      "!24 Badge component",
      "#21 Room note (suspicious)",
    ]);
    expect(facts.get("research")?.[0]).toEqual({
      id: "arxiv-2611.00128",
      label: "SPARQLcirc",
      source: "arxiv.org",
    });
    expect(factsByAgent(null).size).toBe(0);
  });

  it("finds the language model calls each agent made", () => {
    const calls = callsByAgent(demoLlmPanel);
    expect(calls.get("meeting")?.map((call) => call.task)).toEqual(["Writing the agenda"]);
    expect(calls.get("coordinator")?.[0].latency_ms).toBe(3120);
    expect(callsByAgent(null).size).toBe(0);
  });
});

describe("a run's mark", () => {
  it("shows a busy run as busy, a run waiting for you as your turn, a failed one as stopped", () => {
    expect(runStateMark("queued")).toBe("next");
    expect(runStateMark("running")).toBe("active");
    expect(runStateMark("awaiting_approval")).toBe("yours");
    expect(runStateMark("done")).toBe("done");
    expect(runStateMark("failed")).toBe("stopped");
  });
});
