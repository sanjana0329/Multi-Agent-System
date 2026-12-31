import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RunGraph } from "@/components/run/RunGraph";
import type { GraphElements } from "@/lib/contracts";
import type { RunGraphState } from "@/lib/hooks/useRunGraph";
import { demoGraphElements } from "@/mocks/graphElements";
import { DEMO_RUN_ID } from "@/mocks/runs";

// The test browser (jsdom) has no canvas: the drawing is left out, the fact list stays.
vi.mock("react-cytoscapejs", () => ({ default: () => null }));

const ready = (elements: GraphElements): RunGraphState => ({ elements, status: "ready", error: null });
const LOST = "The knowledge graph is not reachable right now. Please try again in a minute.";

describe("RunGraph", () => {
  beforeEach(() => vi.stubEnv("NEXT_PUBLIC_DEMO_MOCKS", "1"));
  afterEach(() => vi.unstubAllEnvs());

  it("shows every fact with its source and says it grows while the agents work", () => {
    render(<RunGraph runId={DEMO_RUN_ID} state={ready(demoGraphElements)} live />);

    const memory = screen.getByRole("region", { name: "Shared memory" });
    expect(within(memory).getByText("12 facts from 4 sources")).toBeVisible();
    expect(within(memory).getByText("Growing while the agents work")).toBeVisible();
  });

  it("opens Why? for a chosen fact with its original source", async () => {
    render(<RunGraph runId={DEMO_RUN_ID} state={ready(demoGraphElements)} live={false} />);

    await userEvent.click(screen.getByRole("button", { name: /#14 Fix SSE reconnect/ }));

    const why = await screen.findByRole("dialog", { name: "Why? #14 Fix SSE reconnect" });
    expect(within(why).getByRole("link", { name: "Open original: GitLab #14 (opens in a new tab)" })).toBeVisible();
    expect(screen.queryByText("Growing while the agents work")).not.toBeInTheDocument();
  });

  it("says so in plain words when a fact's source cannot be found", async () => {
    const unknown: GraphElements = {
      nodes: [{ id: "gitlab-issue-99", label: "#99 Not in the demo", kind: "fact", agent: "project" }],
      edges: [],
    };
    render(<RunGraph runId={DEMO_RUN_ID} state={ready(unknown)} live={false} />);

    await userEvent.click(screen.getByRole("button", { name: /#99 Not in the demo/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent("There is no fact gitlab-issue-99 in this run.");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("has a loading state, an error state, and keeps the facts when one reload fails", () => {
    const { rerender } = render(
      <RunGraph runId={DEMO_RUN_ID} state={{ elements: null, status: "loading", error: null }} live />,
    );
    expect(screen.getByText("Loading the knowledge graph")).toBeInTheDocument();

    rerender(<RunGraph runId={DEMO_RUN_ID} state={{ elements: null, status: "error", error: LOST }} live />);
    expect(screen.getByText(LOST)).toBeVisible();

    rerender(
      <RunGraph runId={DEMO_RUN_ID} state={{ elements: demoGraphElements, status: "error", error: LOST }} live />,
    );
    expect(screen.getByText("12 facts from 4 sources")).toBeVisible();
    expect(screen.getByText(LOST)).toBeVisible();
  });
});
