/**
 * The demo run's LLM calls as the "behind the scenes" panel shows them: the three agents that
 * need language (plan, agenda, e-mails), each request exactly as it leaves Kyudo, so people
 * are only P1-P5. Same request format as the API's agents; fictional data only.
 */
import type { LlmPanel } from "@/lib/contracts";
import { DEMO_RUN_ID } from "./runs";

const MODEL = "qwen3.5-397b-a17b";

export const demoLlmPanel: LlmPanel = {
  run_id: DEMO_RUN_ID,
  calls: [
    {
      task: "Planning the goal",
      agent: "coordinator",
      endpoint: "saia",
      model: MODEL,
      ok: true,
      attempts: 1,
      latency_ms: 3120,
      at: "2026-12-14T09:30:04+01:00",
      request_preview: "Goal: Review all open tasks and deadlines before the winter break",
    },
    {
      task: "Writing the agenda",
      agent: "meeting",
      endpoint: "saia",
      model: MODEL,
      ok: true,
      attempts: 1,
      latency_ms: 4870,
      at: "2026-12-14T09:30:21+01:00",
      request_preview: [
        "Facts:",
        '{"id": "minutes-action-2", "kind": "action_item", "title": "P3: send the abstract draft to P1", "due": "Wed 16 Dec", "why": null, "people": ["P3"]}',
        '{"id": "minutes-action-3", "kind": "action_item", "title": "P5: propose a new outline date", "due": "Thu 17 Dec", "why": null, "people": ["P5"]}',
        '{"id": "gitlab-issue-14", "kind": "issue", "title": "#14 Fix SSE reconnect", "due": "Fri 18 Dec", "why": "due before the meeting", "people": ["P2"]}',
        '{"id": "gitlab-issue-17", "kind": "issue", "title": "#17 Add provenance badge", "due": null, "why": "labelled for the meeting", "people": ["P4"]}',
      ].join("\n"),
    },
    {
      task: "Drafting the e-mails",
      agent: "communication",
      endpoint: "saia",
      model: MODEL,
      ok: true,
      attempts: 2,
      latency_ms: 6410,
      at: "2026-12-14T09:30:29+01:00",
      request_preview: [
        "Agenda:",
        '{"text": "P3 sends the abstract draft to P1 by Wed 16 Dec.", "owner": "P3", "fact_ids": ["minutes-action-2"]}',
        '{"text": "P5 proposes a new outline date by Thu 17 Dec.", "owner": "P5", "fact_ids": ["minutes-action-3"]}',
        '{"text": "#14 Fix SSE reconnect is due Fri 18 Dec.", "owner": "P2", "fact_ids": ["gitlab-issue-14"]}',
      ].join("\n"),
    },
  ],
  saia_used_last_minute: 4,
  saia_limit_per_minute: 10,
  vsr_window: "21:30-23:30",
  vsr_open_now: false,
};
