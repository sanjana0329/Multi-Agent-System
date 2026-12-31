/**
 * Demo runs for mock mode (NEXT_PUBLIC_DEMO_MOCKS=1). Fictional data from kyudo/data/fixtures,
 * built around the demo week Mon 14 – Sun 20 Dec 2026 (Europe/Berlin).
 */
import type { Plan, RunSummary } from "@/lib/contracts";

export const DEMO_RUN_ID = "run-demo-001";
export const DEMO_GOAL = "Review all open tasks and deadlines before the winter break";

export const demoRuns: RunSummary[] = [
  {
    id: DEMO_RUN_ID,
    goal: DEMO_GOAL,
    status: "awaiting_approval",
    created_at: "2026-12-14T09:30:00+01:00",
  },
  {
    id: "run-demo-000",
    goal: "Which new papers on provenance appeared this month?",
    status: "done",
    created_at: "2026-12-11T16:05:00+01:00",
  },
  {
    id: "run-demo-099",
    goal: "Remind tutors about exercise sheet 7",
    status: "failed",
    created_at: "2026-12-10T08:12:00+01:00",
  },
];

export const demoPlan: Plan = {
  goal: DEMO_GOAL,
  created_at: "2026-12-14T09:30:04+01:00",
  tasks: [
    { agent: "project", instruction: "Find open GitLab work that matters for Thursday", parameters: { days: 7 } },
    {
      agent: "research",
      instruction: "Look for new papers on provenance and knowledge graphs",
      parameters: { days: 30 },
    },
    { agent: "teaching", instruction: "Check course deadlines this week", parameters: { horizon_days: 7 } },
    { agent: "student", instruction: "Check thesis milestones this week", parameters: { horizon_days: 7 } },
    {
      agent: "meeting",
      instruction: "Collect open action items from the last minutes",
      parameters: { minutes: "2026-12-10" },
    },
    { agent: "communication", instruction: "Draft follow-up e-mails for the agenda", parameters: {} },
  ],
};
