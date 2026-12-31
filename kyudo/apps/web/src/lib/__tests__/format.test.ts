import { describe, expect, it } from "vitest";
import {
  agentJob,
  agentReads,
  agentLabel,
  daysUntil,
  formatDay,
  formatDayTime,
  formatDue,
  formatSeconds,
  formatStarted,
  formatTime,
  jobWindow,
  runStateLabel,
} from "@/lib/format";

describe("dates for people", () => {
  it("shows a day like 'Wed 16 Dec'", () => {
    expect(formatDay("2026-12-16")).toBe("Wed 16 Dec");
  });

  it("shows a time in Berlin like 'Mon 14 Dec, 09:30'", () => {
    expect(formatDayTime("2026-12-14T08:30:00Z")).toBe("Mon 14 Dec, 09:30");
  });

  it("keeps Berlin time across the summer-time change", () => {
    expect(formatDayTime("2026-10-15T08:00:00Z")).toBe("Thu 15 Oct, 10:00");
  });
});

describe("run states for people", () => {
  it("names every state in plain words", () => {
    expect(runStateLabel("awaiting_approval")).toBe("Waiting for your approval");
    expect(runStateLabel("failed")).toBe("Stopped with an error");
  });
});

describe("due dates for people", () => {
  const mondayMorning = new Date("2026-12-14T09:00:00+01:00");

  it.each([
    ["2026-12-14", "due today"],
    ["2026-12-15", "due tomorrow"],
    ["2026-12-16", "due in 2 days"],
    ["2026-12-13", "1 day overdue"],
    ["2026-12-11", "3 days overdue"],
  ])("%s is %s", (due, expected) => {
    expect(formatDue(due, mondayMorning)).toBe(expected);
  });

  it("counts from the Berlin calendar day, not UTC", () => {
    const lateSundayUtc = new Date("2026-12-13T23:30:00Z");
    expect(formatDue("2026-12-14", lateSundayUtc)).toBe("due today");
  });
});

describe("agent names for people", () => {
  it("never shows an internal id", () => {
    expect(agentLabel("paper_journey")).toBe("Paper Journey");
    expect(agentLabel("evidence")).toBe("Evidence Checker");
    expect(agentLabel("coordinator")).toBe("Coordinator");
  });

  it("turns an unknown id into words instead of showing it raw", () => {
    expect(agentLabel("grant_finder")).toBe("Grant finder");
  });
});

describe("days until a date", () => {
  it("counts Berlin calendar days to the final pitch", () => {
    expect(daysUntil("2027-02-04", new Date("2026-12-14T09:00:00+01:00"))).toBe(52);
  });
});

describe("what an agent works with, for people", () => {
  it("names the source each agent reads, as the agents say it", () => {
    expect(agentReads("research")).toBe("arXiv");
    expect(agentReads("project")).toBe("GitLab");
    expect(agentReads("meeting")).toBe("the minutes of the last meeting");
    expect(agentReads("evidence")).toBe("every line and its source");
  });

  it("says nothing for an agent it does not know", () => {
    expect(agentReads("grant_finder")).toBeNull();
  });

  it("turns a job's settings into a time window", () => {
    expect(jobWindow({ days: 30 })).toBe("the last 30 days");
    expect(jobWindow({ horizon_days: 7 })).toBe("the next 7 days");
    expect(jobWindow({ days: 1 })).toBe("the last day");
    expect(jobWindow({ minutes: "2026-12-10" })).toBe("the minutes of Thu 10 Dec");
  });

  it("has no window for settings without one", () => {
    expect(jobWindow({})).toBeNull();
    expect(jobWindow({ days: "soon" })).toBeNull();
  });

  it("says in one sentence what an agent reads for its job", () => {
    expect(agentJob("project", { days: 7 })).toBe("Reads GitLab for the last 7 days.");
    expect(agentJob("teaching", { horizon_days: 7 })).toBe("Reads the course calendar for the next 7 days.");
    expect(agentJob("meeting", { minutes: "2026-12-10" })).toBe("Reads the minutes of Thu 10 Dec.");
    expect(agentJob("communication", {})).toBe("Reads the agenda.");
    expect(agentJob("evidence", {})).toBe("Checks every line against its source.");
    expect(agentJob("grant_finder", { days: 7 })).toBeNull();
  });

  it("shows a duration like people say it, never 0", () => {
    expect(formatSeconds(3120)).toBe("3.1 s");
    expect(formatSeconds(3000)).toBe("3 s");
    expect(formatSeconds(20)).toBe("0.1 s");
    expect(formatSeconds(12_400)).toBe("12 s");
    expect(formatSeconds(64_000)).toBe("1 min 4 s");
  });

  it("shows a time of day in Berlin, with seconds where the order of steps matters", () => {
    expect(formatTime("2026-12-14T08:30:05Z")).toBe("09:30");
    expect(formatTime("2026-12-14T09:30:05+01:00", true)).toBe("09:30:05");
  });

  it("says when a run started", () => {
    expect(formatStarted("2026-12-14T09:12:00+01:00")).toBe("Started Mon 14 Dec at 09:12");
  });
});
