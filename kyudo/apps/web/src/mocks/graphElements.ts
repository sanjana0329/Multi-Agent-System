/**
 * Knowledge-graph view of the demo run: 12 facts, their 4 sources, and one
 * `wasDerivedFrom` edge per fact. Labels are short enough for a projector.
 */
import type { AgentName, GraphEdge, GraphNode } from "@/lib/contracts";

const fact = (id: string, label: string, agent: AgentName): GraphNode => ({ id, label, kind: "fact", agent });
const source = (id: string, label: string): GraphNode => ({ id, label, kind: "source" });

const factNodes: GraphNode[] = [
  fact("gitlab-issue-14", "#14 Fix SSE reconnect", "project"),
  fact("gitlab-issue-17", "#17 Provenance badge", "project"),
  fact("gitlab-mr-24", "!24 Badge component", "project"),
  fact("gitlab-issue-21", "#21 Room note (suspicious)", "project"),
  fact("arxiv-2611.00128", "SPARQLcirc", "research"),
  fact("arxiv-2610.37237", "GraphRAGProv", "research"),
  fact("thesis-p3-abstract", "Abstract due Fri 18 Dec", "student"),
  fact("thesis-p5-outline", "Outline overdue", "student"),
  fact("course-sheet-07", "Sheet 7 due Wed 16 Dec", "teaching"),
  fact("minutes-action-1", "Fix SSE before demo", "meeting"),
  fact("minutes-action-2", "Send abstract draft", "meeting"),
  fact("minutes-action-3", "New outline date", "meeting"),
];

const sourceOf: Record<string, string> = {
  "gitlab-issue-14": "src-gitlab",
  "gitlab-issue-17": "src-gitlab",
  "gitlab-mr-24": "src-gitlab",
  "gitlab-issue-21": "src-gitlab",
  "arxiv-2611.00128": "src-arxiv",
  "arxiv-2610.37237": "src-arxiv",
  "thesis-p3-abstract": "src-files",
  "thesis-p5-outline": "src-files",
  "course-sheet-07": "src-teaching",
  "minutes-action-1": "src-files",
  "minutes-action-2": "src-files",
  "minutes-action-3": "src-files",
};

const sourceNodes: GraphNode[] = [
  source("src-gitlab", "gitlab.example.org"),
  source("src-arxiv", "arxiv.org"),
  source("src-files", "files.example.org"),
  source("src-teaching", "teaching.example.org"),
];

const edges: GraphEdge[] = factNodes.map((n) => ({
  id: `e-${n.id}`,
  source: n.id,
  target: sourceOf[n.id],
  label: "wasDerivedFrom",
}));

export const demoGraphElements: { nodes: GraphNode[]; edges: GraphEdge[] } = {
  nodes: [...factNodes, ...sourceNodes],
  edges,
};
