import { describe, expect, it } from "vitest";
import {
  digestOf,
  foundLine,
  monthTotals,
  runFilters,
  runPill,
  sinceLine,
  teamLine,
  type RunDigest,
} from "@/components/runs/runsModel";
import type { RunSummary } from "@/lib/contracts";
import { demoDraft } from "@/mocks/draft";
import { demoGraphElements } from "@/mocks/graphElements";
import { demoPlan, demoRuns } from "@/mocks/runs";

describe("the runs table", () => {
  it("counts who worked on a run: the agents that read, and the writers", () => {
    expect(
      teamLine(
        demoPlan.tasks.map((task) => task.agent),
        "awaiting_approval",
      ),
    ).toBe("5 agents, 1 writer");
    expect(teamLine(["research"], "done")).toBe("Research only");
    expect(teamLine(["student", "communication"], "done")).toBe("Student, 1 writer");
    expect(teamLine(null, "running")).toBe("The Coordinator is planning");
    expect(teamLine(null, "failed")).toBe("Stopped before a plan was made");
  });

  it("says what a run found: its facts and its drafts", () => {
    const digest = digestOf(demoPlan, demoGraphElements, demoDraft);
    expect(digest.agents).toEqual(["project", "research", "teaching", "student", "meeting", "communication"]);
    expect(foundLine(digest)).toBe("12 facts, 6 drafts");
    expect(foundLine({ ...digest, facts: 1, drafts: 0 })).toBe("1 fact");
    expect(foundLine({ agents: null, facts: null, drafts: null, removed: null })).toBe("Nothing yet");
    expect(foundLine({ ...digest, facts: 0, drafts: 0 })).toBe("Nothing found");
  });

  it("names each state the way the person reads it", () => {
    expect(runPill("awaiting_approval")).toEqual({ label: "Waiting for you", tone: "waiting" });
    expect(runPill("done")).toEqual({ label: "Sent", tone: "plain" });
    expect(runPill("running")).toEqual({ label: "Working", tone: "working" });
    expect(runPill("queued")).toEqual({ label: "Working", tone: "working" });
    expect(runPill("failed")).toEqual({ label: "Stopped", tone: "stopped" });
  });

  it("offers all runs, those waiting for you and those sent, with their counts", () => {
    const filters = runFilters(demoRuns);
    expect(filters.map((f) => f.label)).toEqual(["All (3)", "Waiting for you (1)", "Sent (1)"]);
    expect(demoRuns.filter(filters[1].keeps).map((run) => run.id)).toEqual(["run-demo-001"]);
    expect(demoRuns.filter(filters[0].keeps)).toHaveLength(3);
  });

  it("adds up the margin: facts found, lines taken out and drafts you decided on", () => {
    const digests = new Map<string, RunDigest>([
      ["run-demo-001", { agents: [], facts: 12, drafts: 6, removed: 1 }],
      ["run-demo-000", { agents: [], facts: 3, drafts: 1, removed: 2 }],
      ["run-demo-099", { agents: null, facts: null, drafts: null, removed: null }],
    ]);
    expect(monthTotals(demoRuns, digests)).toEqual({ facts: 15, removed: 3, decided: 1 });
  });

  it("says since when the list goes back", () => {
    expect(sinceLine(demoRuns)).toBe("Since Thu 10 Dec");
    const none: RunSummary[] = [];
    expect(sinceLine(none)).toBe("No runs yet");
  });
});
