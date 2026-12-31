/**
 * The draft waiting for approval at the end of the demo run: 5 sourced agenda lines,
 * 3 e-mails (one each to approve, edit and reject), 2 GitLab issues for action items not yet tracked
 * in GitLab, and 1 line the Evidence Checker removed because it had no source.
 */
import type { Draft } from "@/lib/contracts";
import { DEMO_RUN_ID } from "./runs";

export const demoDraft: Draft = {
  run_id: DEMO_RUN_ID,
  agenda: [
    {
      id: "a1",
      text: "#14 Fix SSE reconnect is due Fri 18 Dec – Jonas Becker and Lena Schmidt",
      fact_ids: ["gitlab-issue-14", "minutes-action-1"],
      owner: "P2",
      kind: "deadline",
      verification: "verified",
    },
    {
      id: "a2",
      text: "Agree the wording of the provenance badge (#17); merge request !24 has waited for review since Thu 10 Dec",
      fact_ids: ["gitlab-issue-17", "gitlab-mr-24"],
      owner: "P4",
      kind: "decision",
      verification: "verified",
    },
    {
      id: "a3",
      text: "Anna Müller's thesis abstract is due Fri 18 Dec",
      fact_ids: ["thesis-p3-abstract", "minutes-action-2"],
      owner: "P3",
      kind: "deadline",
      verification: "verified",
    },
    {
      id: "a4",
      text: "2 new papers on provenance: SPARQLcirc and GraphRAGProv",
      fact_ids: ["arxiv-2611.00128", "arxiv-2610.37237"],
      owner: null,
      kind: "paper",
      verification: "not_checked",
    },
    {
      id: "a5",
      text: "Khushal Senghani proposes a new date for the thesis outline (was due Fri 11 Dec)",
      fact_ids: ["minutes-action-3", "thesis-p5-outline"],
      owner: "P5",
      kind: "action_item",
      verification: "verified",
    },
  ],
  emails: [
    {
      id: "e1",
      to: ["jonas.becker@example.org", "lena.schmidt@example.org"],
      subject: "Thursday's meeting: SSE reconnect (#14) due Fri 18 Dec",
      body:
        "Hi Jonas, hi Lena,\n\n#14 Fix SSE reconnect is on Thursday's agenda. It is due Fri 18 Dec. " +
        "Could you give a short status in the meeting?\n\nThanks,\nClara",
      fact_ids: ["gitlab-issue-14"],
    },
    {
      id: "e2",
      to: ["anna.mueller@example.org"],
      subject: "Your abstract is due Fri 18 Dec",
      body:
        "Hi Anna,\n\na reminder that your thesis abstract is due Fri 18 Dec. " +
        "If you send the draft by Wed 16 Dec, I can give feedback before Thursday.\n\nBest,\nClara",
      fact_ids: ["thesis-p3-abstract", "minutes-action-2"],
    },
    {
      id: "e3",
      to: ["khushal.senghani@example.org"],
      subject: "A new date for your thesis outline",
      body:
        "Hi Khushal,\n\nyour thesis outline was due Fri 11 Dec. " +
        "Could you propose a new date by Thu 17 Dec, so we can agree on it in Thursday's meeting?\n\nBest,\nClara",
      fact_ids: ["minutes-action-3", "thesis-p5-outline"],
    },
  ],
  removed: [
    {
      item_id: "a6",
      text: "Room 1/B201 is booked for Thursday",
      reason: "No source for: room booking",
    },
  ],
  issues: [
    {
      id: "i1",
      title: "Send the abstract draft to Clara Weber",
      description: [
        "Action item from the group meeting on Thu 10 Dec, not yet tracked in GitLab.",
        "",
        "- Owner: Anna Müller",
        "- Due: Wed 16 Dec",
        "",
        "Source: [Minutes Thu 10 Dec](https://files.example.org/vsr-demo/minutes/2026-12-10.md)",
      ].join("\n"),
      due: "2026-12-16",
      fact_ids: ["minutes-action-2"],
    },
    {
      id: "i2",
      title: "Propose a new outline date",
      description: [
        "Action item from the group meeting on Thu 10 Dec, not yet tracked in GitLab.",
        "",
        "- Owner: Khushal Senghani",
        "- Due: Thu 17 Dec",
        "",
        "Source: [Minutes Thu 10 Dec](https://files.example.org/vsr-demo/minutes/2026-12-10.md)",
      ].join("\n"),
      due: "2026-12-17",
      fact_ids: ["minutes-action-3"],
    },
  ],
};
