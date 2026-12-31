/**
 * The two older demo runs, so the runs table and the inbox show real differences in mock mode:
 * Fri 11 Dec a Research-only run whose note to the group was sent, and Thu 10 Dec a run that
 * stopped before it wrote anything. Fictional data around the demo week (Europe/Berlin).
 */
import type { Draft, GraphElements, Plan } from "@/lib/contracts";
import { demoGraphElements } from "./graphElements";

export interface PastRun {
  plan: Plan | null;
  graph: GraphElements;
  /** Null when the run stopped before the writers had anything to draft. */
  draft: Draft | null;
}

const PAPERS = new Set(["arxiv-2611.00128", "arxiv-2610.37237", "src-arxiv"]);

export const pastRuns: Record<string, PastRun> = {
  "run-demo-000": {
    plan: {
      goal: "Which new papers on provenance appeared this month?",
      created_at: "2026-12-11T16:05:03+01:00",
      tasks: [
        {
          agent: "research",
          instruction: "Look for new papers on provenance and knowledge graphs",
          parameters: { days: 30 },
        },
        { agent: "communication", instruction: "Write the group a short note on the papers", parameters: {} },
      ],
    },
    graph: {
      nodes: demoGraphElements.nodes.filter((node) => PAPERS.has(node.id)),
      edges: demoGraphElements.edges.filter((edge) => PAPERS.has(edge.source)),
    },
    draft: {
      run_id: "run-demo-000",
      agenda: [],
      emails: [
        {
          id: "e1",
          to: [
            "jonas.becker@example.org",
            "anna.mueller@example.org",
            "lena.schmidt@example.org",
            "khushal.senghani@example.org",
          ],
          subject: "2 new papers on provenance: SPARQLcirc and GraphRAGProv",
          body:
            "Hi all,\n\ntwo new papers on arXiv are close to our provenance work: SPARQLcirc and GraphRAGProv. " +
            "Links are in the shared memory.\n\nBest,\nClara",
          fact_ids: ["arxiv-2611.00128", "arxiv-2610.37237"],
        },
      ],
      removed: [],
      issues: [],
    },
  },
  "run-demo-099": {
    plan: {
      goal: "Remind tutors about exercise sheet 7",
      created_at: "2026-12-10T08:12:02+01:00",
      tasks: [
        { agent: "teaching", instruction: "Check course deadlines this week", parameters: { horizon_days: 7 } },
        { agent: "communication", instruction: "Draft a reminder to the tutors", parameters: {} },
      ],
    },
    graph: { nodes: [], edges: [] },
    draft: null,
  },
};
