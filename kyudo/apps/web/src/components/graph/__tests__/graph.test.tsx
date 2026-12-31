import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ElementDefinition } from "cytoscape";
import { describe, expect, it, vi } from "vitest";
import { KnowledgeGraphView } from "@/components/graph/KnowledgeGraphView";
import { demoGraphElements } from "@/mocks/graphElements";

type NodeHandler = (event: { target: { data: (key: string) => unknown } }) => void;

// The test browser (jsdom) has no canvas, so Cytoscape is replaced by a stand-in. It hands
// the view a tiny fake graph that remembers each event handler, so a test can "tap" a node.
const canvas = vi.hoisted(() => ({
  elements: [] as ElementDefinition[],
  handlers: new Map<string, NodeHandler>(),
}));

vi.mock("react-cytoscapejs", () => ({
  default: (props: { elements: ElementDefinition[]; cy?: (core: unknown) => void }) => {
    canvas.elements = props.elements;
    props.cy?.({
      on: (event: string, _selector: string, handler: NodeHandler) => canvas.handlers.set(event, handler),
      fit: () => undefined,
    });
    return null;
  },
}));

function tapNode(id: string, kind: "fact" | "source"): void {
  canvas.handlers.get("tap")?.({ target: { data: (key) => ({ id, kind })[key] } });
}

describe("KnowledgeGraphView", () => {
  it("renders the demo facts and calls onSelect with the fact id when one is chosen", async () => {
    const onSelect = vi.fn();
    render(<KnowledgeGraphView elements={demoGraphElements} onSelect={onSelect} />);

    await userEvent.click(screen.getByRole("button", { name: /#14 Fix SSE reconnect/ }));

    expect(onSelect).toHaveBeenCalledWith("gitlab-issue-14");
    expect(screen.getAllByRole("button")).toHaveLength(12);
  });

  it("draws every fact and source, and a tap on a fact in the drawing calls onSelect", () => {
    const onSelect = vi.fn();
    render(<KnowledgeGraphView elements={demoGraphElements} onSelect={onSelect} />);

    expect(canvas.elements).toHaveLength(12 + 4 + 12);
    tapNode("src-arxiv", "source");
    expect(onSelect).not.toHaveBeenCalled();
    tapNode("arxiv-2611.00128", "fact");
    expect(onSelect).toHaveBeenCalledWith("arxiv-2611.00128");
  });

  it("sums up the graph and lists the facts under the agent that found them, in words", () => {
    render(<KnowledgeGraphView elements={demoGraphElements} onSelect={vi.fn()} />);

    expect(screen.getByText("12 facts from 4 sources")).toBeInTheDocument();
    const research = screen.getByRole("list", { name: "Research found 2 facts" });
    expect(
      within(research)
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["SPARQLcirc from arxiv.org", "GraphRAGProv from arxiv.org"]);
    expect(screen.getByRole("list", { name: "Meeting found 3 facts" })).toBeInTheDocument();
  });

  it("says what will appear when the shared memory is still empty", () => {
    render(<KnowledgeGraphView elements={{ nodes: [], edges: [] }} onSelect={vi.fn()} />);

    expect(screen.getByText("No facts in the shared memory yet")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
