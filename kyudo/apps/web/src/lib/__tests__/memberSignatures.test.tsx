/**
 * Every member component keeps the props the team agreed on and renders with them.
 * The typed examples below are checked by `npm run typecheck`; if one fails, a component's
 * props changed. The render test makes sure every component (placeholder or real) works.
 */
import { render } from "@testing-library/react";
import type { ComponentType } from "react";
import { describe, expect, it } from "vitest";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ConfidenceMeter } from "@/components/ui/ConfidenceMeter";
import { SourceChip } from "@/components/ui/SourceChip";
import { GoalComposer } from "@/components/goal/GoalComposer";
import { ExampleGoals } from "@/components/goal/ExampleGoals";
import { WhyPanel } from "@/components/why/WhyPanel";
import { AgentCard } from "@/components/run/AgentCard";
import { RunTimeline } from "@/components/run/RunTimeline";
import { PlanSummary } from "@/components/run/PlanSummary";
import { AudienceForm } from "@/components/qr/AudienceForm";
import { QrPoster } from "@/components/qr/QrPoster";
import { LockedAgentCard } from "@/components/teaser/LockedAgentCard";
import { AgendaReview } from "@/components/inbox/AgendaReview";
import { EmailDraftCard } from "@/components/inbox/EmailDraftCard";
import { RemovedItems } from "@/components/inbox/RemovedItems";
import { KnowledgeGraphView } from "@/components/graph/KnowledgeGraphView";
import { demoDraft } from "@/mocks/draft";
import { demoGraphElements } from "@/mocks/graphElements";
import { demoProvenance } from "@/mocks/provenance";
import { demoRunEvents } from "@/mocks/runEvents";
import { demoPlan } from "@/mocks/runs";

const examples = {
  StatusBadge: { status: "verified", size: "sm" } satisfies Parameters<typeof StatusBadge>[0],
  ConfidenceMeter: { value: 0.92, label: "Confidence" } satisfies Parameters<typeof ConfidenceMeter>[0],
  SourceChip: { href: "https://arxiv.org/abs/2611.00128", label: "arXiv", kind: "arxiv" } satisfies Parameters<
    typeof SourceChip
  >[0],
  GoalComposer: { onSubmit: async () => {}, disabled: false } satisfies Parameters<typeof GoalComposer>[0],
  ExampleGoals: { examples: ["Prepare Thursday's group meeting"], onPick: () => {} } satisfies Parameters<
    typeof ExampleGoals
  >[0],
  WhyPanel: {
    open: true,
    title: "#14 Fix SSE reconnect",
    provenance: [demoProvenance["gitlab-issue-14"]],
    onClose: () => {},
  } satisfies Parameters<typeof WhyPanel>[0],
  AgentCard: { agent: "research", status: "done", findingCount: 2, headline: "SPARQLcirc" } satisfies Parameters<
    typeof AgentCard
  >[0],
  RunTimeline: { events: demoRunEvents } satisfies Parameters<typeof RunTimeline>[0],
  PlanSummary: { plan: demoPlan } satisfies Parameters<typeof PlanSummary>[0],
  AudienceForm: {
    onSubmit: async () => ({ accepted: true, reason: null, remaining: 4 }),
  } satisfies Parameters<typeof AudienceForm>[0],
  QrPoster: { url: "https://kyudo.example.org/qr", remaining: 5 } satisfies Parameters<typeof QrPoster>[0],
  LockedAgentCard: {
    number: "08",
    name: "Paper Journey",
    promise: "Guides a paper from topic to submission",
    unlocksOn: "2027-02-04",
    today: new Date("2026-12-14T09:00:00+01:00"),
  } satisfies Parameters<typeof LockedAgentCard>[0],
  AgendaReview: { items: demoDraft.agenda, onWhy: () => {} } satisfies Parameters<typeof AgendaReview>[0],
  EmailDraftCard: { draft: demoDraft.emails[0], onDecide: () => {} } satisfies Parameters<typeof EmailDraftCard>[0],
  RemovedItems: { items: demoDraft.removed } satisfies Parameters<typeof RemovedItems>[0],
  KnowledgeGraphView: { elements: demoGraphElements, onSelect: () => {} } satisfies Parameters<
    typeof KnowledgeGraphView
  >[0],
};

const components = {
  StatusBadge,
  ConfidenceMeter,
  SourceChip,
  GoalComposer,
  ExampleGoals,
  WhyPanel,
  AgentCard,
  RunTimeline,
  PlanSummary,
  AudienceForm,
  QrPoster,
  LockedAgentCard,
  AgendaReview,
  EmailDraftCard,
  RemovedItems,
  KnowledgeGraphView,
};

type Name = keyof typeof components;

// The graph view draws on a canvas, which the test browser (jsdom) does not have.
const NEEDS_A_REAL_BROWSER: Name[] = ["KnowledgeGraphView"];

describe("member components", () => {
  it.each(Object.keys(components))("%s is exported with an example", (name) => {
    expect(typeof components[name as Name]).toBe("function");
    expect(examples[name as Name]).toBeDefined();
  });

  it.each(Object.keys(components).filter((name) => !NEEDS_A_REAL_BROWSER.includes(name as Name)))(
    "%s renders with its example",
    (name) => {
      const Component = components[name as Name] as ComponentType<Record<string, unknown>>;
      const { container } = render(<Component {...examples[name as Name]} />);
      expect(container.textContent?.trim()).not.toBe("");
    },
  );
});
