"""The Kyudo graph: Goal → Plan → collect → agenda → e-mails → issues → check → approval → send.

uv run python -m kyudo_api.graph.build   # writes kyudo/docs/adr/graph.md (Mermaid)
"""

from pathlib import Path

from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.graph import END, START, StateGraph
from langgraph.graph.state import CompiledStateGraph

from kyudo_api.graph.deps import EngineDeps
from kyudo_api.graph.nodes.approval import approval, send
from kyudo_api.graph.nodes.collect import collect
from kyudo_api.graph.nodes.communication import communication
from kyudo_api.graph.nodes.coordinator import COLLECTORS, coordinator, fan_out
from kyudo_api.graph.nodes.evidence import evidence
from kyudo_api.graph.nodes.issues import issues
from kyudo_api.graph.nodes.meeting import meeting
from kyudo_api.graph.state import KyudoState

KyudoGraph = CompiledStateGraph[KyudoState, EngineDeps, KyudoState, KyudoState]
DIAGRAM = Path(__file__).resolve().parents[4] / "docs" / "adr" / "graph.md"


def build_graph(checkpointer: BaseCheckpointSaver[str] | None = None) -> KyudoGraph:
    """Compile the graph; with a checkpointer a run can pause for approval and resume later."""
    graph = StateGraph(KyudoState, context_schema=EngineDeps)
    graph.add_node("coordinator", coordinator)
    for agent in COLLECTORS:
        # Each collecting agent receives its own job (AgentJob) through Send. LangGraph's type
        # hints only accept the graph state as node input; at runtime this is the documented
        # map-reduce pattern and the whole-run tests cover it.
        graph.add_node(agent, collect)  # type: ignore[call-overload]
    graph.add_node("meeting", meeting)
    graph.add_node("communication", communication)
    graph.add_node("issues", issues)
    graph.add_node("evidence", evidence)
    graph.add_node("approval", approval)
    graph.add_node("send", send)

    graph.add_edge(START, "coordinator")
    graph.add_conditional_edges("coordinator", fan_out, [*COLLECTORS, "meeting"])
    for agent in COLLECTORS:
        graph.add_edge(agent, "meeting")
    graph.add_edge("meeting", "communication")
    graph.add_edge("communication", "issues")
    graph.add_edge("issues", "evidence")
    graph.add_edge("evidence", "approval")
    graph.add_edge("approval", "send")
    graph.add_edge("send", END)
    return graph.compile(checkpointer=checkpointer)


def diagram() -> str:
    """The graph as a Markdown page with a Mermaid diagram (GitLab draws it)."""
    mermaid = build_graph().get_graph().draw_mermaid()
    return (
        "# Kyudo agent graph\n\n"
        "Generated from `kyudo_api/graph/build.py` with "
        "`uv run python -m kyudo_api.graph.build`. Do not edit by hand.\n\n"
        f"```mermaid\n{mermaid.strip()}\n```\n"
    )


if __name__ == "__main__":
    DIAGRAM.write_text(diagram(), encoding="utf-8")
    print(f"Wrote {DIAGRAM}")
