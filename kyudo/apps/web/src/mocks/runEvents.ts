/**
 * The full demo run as the run view receives it, in order. Mock mode replays these one by one.
 */
import type { RunEvent } from "@/lib/contracts";
import { DEMO_RUN_ID } from "./runs";

const at = (time: string) => `2026-12-14T${time}+01:00`;
const ev = (
  agent: RunEvent["agent"],
  status: RunEvent["status"],
  message: string,
  finding_count: number,
  time: string,
): RunEvent => ({ run_id: DEMO_RUN_ID, agent, status, message, finding_count, at: at(time) });

/** "Kept …" lines: one per fact, sent while the agent is still working, right before its "done". */
const kept = (agent: RunEvent["agent"], facts: [title: string, source: string][], time: string): RunEvent[] =>
  facts.map(([title, source], index) => ev(agent, "working", `Kept ${title} (${source})`, index + 1, time));

export const demoRunEvents: RunEvent[] = [
  ev("coordinator", "working", "Coordinator is planning the goal", 0, "09:30:01"),
  ev("coordinator", "done", "Coordinator planned 6 tasks for 6 agents", 0, "09:30:04"),
  ev("project", "working", "Project is reading GitLab", 0, "09:30:05"),
  ev("research", "working", "Research is searching arXiv", 0, "09:30:05"),
  ev("teaching", "working", "Teaching is reading the course calendar", 0, "09:30:05"),
  ev("student", "working", "Student is checking thesis milestones", 0, "09:30:05"),
  ...kept("teaching", [["Sheet 7 due Wed 16 Dec", "Course calendar"]], "09:30:07"),
  ev("teaching", "done", "Teaching found 1 deadline: sheet 7 due Wed 16 Dec", 1, "09:30:07"),
  ...kept(
    "student",
    [
      ["Abstract due Fri 18 Dec", "theses.yaml"],
      ["Outline overdue", "theses.yaml"],
    ],
    "09:30:08",
  ),
  ev("student", "done", "Student found 2 thesis milestones", 2, "09:30:08"),
  ...kept(
    "project",
    [
      ["#14 Fix SSE reconnect", "GitLab #14"],
      ["#17 Provenance badge", "GitLab #17"],
      ["!24 Badge component", "GitLab !24"],
      ["#21 Room note", "GitLab #21"],
    ],
    "09:30:11",
  ),
  ev("project", "done", "Project found 4 open items, 1 flagged as suspicious", 4, "09:30:11"),
  ...kept(
    "research",
    [
      ["SPARQLcirc", "arXiv 2611.00128"],
      ["GraphRAGProv", "arXiv 2610.37237"],
    ],
    "09:30:14",
  ),
  ev("research", "done", "Research found 2 new papers", 2, "09:30:14"),
  // As in the real graph: Meeting reads the minutes once the others are done, then writes the agenda.
  ev("meeting", "working", "Meeting is reading the minutes of Thu 10 Dec", 0, "09:30:14"),
  ...kept(
    "meeting",
    [
      ["Fix SSE before demo", "Minutes Thu 10 Dec"],
      ["Send abstract draft", "Minutes Thu 10 Dec"],
      ["New outline date", "Minutes Thu 10 Dec"],
    ],
    "09:30:15",
  ),
  ev("meeting", "done", "Meeting found 3 open action items", 3, "09:30:15"),
  ev("meeting", "working", "Meeting is writing the agenda", 0, "09:30:15"),
  ev("meeting", "done", "Meeting wrote an agenda with 5 items", 5, "09:30:19"),
  ev("communication", "working", "Communication is drafting e-mails", 0, "09:30:19"),
  ev("communication", "done", "Communication drafted 3 e-mails", 3, "09:30:22"),
  ev("project", "done", "Project proposes 2 GitLab issues for action items nobody tracks yet", 2, "09:30:23"),
  ev("evidence", "working", "Evidence Checker is checking every line against its source", 0, "09:30:23"),
  ev("evidence", "done", "Evidence Checker removed 1 item without a source", 1, "09:30:25"),
];

/** A run where one agent fails and the others continue: for designing the error state. */
export const demoRunEventsWithError: RunEvent[] = demoRunEvents.flatMap((event) => {
  if (event.agent !== "research" || (event.status === "working" && event.finding_count === 0)) return [event];
  if (event.status !== "done") return [];
  return [ev("research", "error", "Research could not reach arXiv – the other agents continue", 0, "09:30:14")];
});
