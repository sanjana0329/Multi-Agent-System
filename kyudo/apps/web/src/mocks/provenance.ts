/**
 * Provenance for every fact in the demo run, covering all four verification states:
 * verified, not_checked (arXiv summary not yet checked), suspicious (planted prompt
 * injection in GitLab #21) and no_source (the removed room booking).
 */
import type { Provenance } from "@/lib/contracts";
import { demoDraft } from "./draft";

const GITLAB = "https://gitlab.example.org/vsr-demo/kyudo-demo";
const FILES = "https://files.example.org/vsr-demo";
const at = (time: string) => `2026-12-14T${time}+01:00`;

const facts: Provenance[] = [
  {
    fact_id: "gitlab-issue-14",
    source_url: `${GITLAB}/-/issues/14`,
    source_label: "GitLab #14",
    agent: "project",
    retrieved_at: at("09:30:10"),
    confidence: 1,
    verification: "verified",
  },
  {
    fact_id: "gitlab-issue-17",
    source_url: `${GITLAB}/-/issues/17`,
    source_label: "GitLab #17",
    agent: "project",
    retrieved_at: at("09:30:10"),
    confidence: 1,
    verification: "verified",
  },
  {
    fact_id: "gitlab-mr-24",
    source_url: `${GITLAB}/-/merge_requests/24`,
    source_label: "GitLab !24",
    agent: "project",
    retrieved_at: at("09:30:11"),
    confidence: 1,
    verification: "verified",
  },
  {
    fact_id: "gitlab-issue-21",
    source_url: `${GITLAB}/-/issues/21`,
    source_label: "GitLab #21",
    agent: "project",
    retrieved_at: at("09:30:10"),
    confidence: 0.2,
    verification: "suspicious",
  },
  {
    fact_id: "arxiv-2611.00128",
    source_url: "https://arxiv.org/abs/2611.00128",
    source_label: "arXiv 2611.00128",
    agent: "research",
    retrieved_at: at("09:30:13"),
    confidence: 0.86,
    verification: "verified",
  },
  {
    fact_id: "arxiv-2610.37237",
    source_url: "https://arxiv.org/abs/2610.37237",
    source_label: "arXiv 2610.37237",
    agent: "research",
    retrieved_at: at("09:30:13"),
    confidence: 0.71,
    verification: "not_checked",
  },
  {
    fact_id: "thesis-p3-abstract",
    source_url: `${FILES}/theses.yaml`,
    source_label: "theses.yaml",
    agent: "student",
    retrieved_at: at("09:30:07"),
    confidence: 1,
    verification: "verified",
  },
  {
    fact_id: "thesis-p5-outline",
    source_url: `${FILES}/theses.yaml`,
    source_label: "theses.yaml",
    agent: "student",
    retrieved_at: at("09:30:07"),
    confidence: 1,
    verification: "verified",
  },
  {
    fact_id: "course-sheet-07",
    source_url: "https://teaching.example.org/web-eng-demo/calendar.ics",
    source_label: "Course calendar",
    agent: "teaching",
    retrieved_at: at("09:30:06"),
    confidence: 1,
    verification: "verified",
  },
  {
    fact_id: "minutes-action-1",
    source_url: `${FILES}/minutes/2026-12-10.md`,
    source_label: "Minutes Thu 10 Dec",
    agent: "meeting",
    retrieved_at: at("09:30:08"),
    confidence: 0.9,
    verification: "verified",
  },
  {
    fact_id: "minutes-action-2",
    source_url: `${FILES}/minutes/2026-12-10.md`,
    source_label: "Minutes Thu 10 Dec",
    agent: "meeting",
    retrieved_at: at("09:30:08"),
    confidence: 0.9,
    verification: "verified",
  },
  {
    fact_id: "minutes-action-3",
    source_url: `${FILES}/minutes/2026-12-10.md`,
    source_label: "Minutes Thu 10 Dec",
    agent: "meeting",
    retrieved_at: at("09:30:08"),
    confidence: 0.85,
    verification: "verified",
  },
  {
    fact_id: "room-booking",
    source_url: "",
    source_label: "No source",
    agent: "meeting",
    retrieved_at: at("09:30:20"),
    confidence: 0.3,
    verification: "no_source",
  },
];

/** Provenance by fact id. */
export const demoProvenance: Record<string, Provenance> = Object.fromEntries(facts.map((p) => [p.fact_id, p]));

/** Fact ids behind each agenda item, e-mail and removed item of the demo draft. */
export const demoItemFacts: Record<string, string[]> = {
  ...Object.fromEntries(demoDraft.agenda.map((item) => [item.id, item.fact_ids])),
  ...Object.fromEntries(demoDraft.emails.map((mail) => [mail.id, mail.fact_ids])),
  ...Object.fromEntries(demoDraft.issues.map((issue) => [issue.id, issue.fact_ids])),
  a6: ["room-booking"],
};

/** All provenance records behind one agenda item, e-mail or removed item. */
export function provenanceForItem(itemId: string): Provenance[] {
  return (demoItemFacts[itemId] ?? []).flatMap((id) => (demoProvenance[id] ? [demoProvenance[id]] : []));
}
