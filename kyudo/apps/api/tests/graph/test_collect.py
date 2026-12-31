"""The collecting agents: live progress lines while they read, one line per kept fact."""

from kyudo_api.contracts import PlanTask
from kyudo_api.graph.nodes.collect import gather
from kyudo_api.graph.state import AgentJob
from tests.graph.fakes import RUN_ID, ScriptedSources, finding, make_deps


def _job(agent: str = "project") -> AgentJob:
    return {
        "run_id": RUN_ID,
        "task": PlanTask.model_validate({"agent": agent, "instruction": "Read"}),
    }


async def test_each_kept_fact_is_reported_with_its_source_before_done() -> None:
    sources = ScriptedSources(
        {
            "project": [
                finding("14", title="#14 Fix SSE reconnect", source_label="GitLab #14"),
                finding("17", title="#17 Provenance badge", source_label="GitLab #17"),
            ]
        }
    )
    deps, recorder = make_deps(sources=sources)

    findings, problem = await gather(deps, _job())

    assert problem is None
    assert len(findings) == 2
    assert recorder.messages("project") == [
        "Project is reading GitLab",
        "Kept #14 Fix SSE reconnect (GitLab #14)",
        "Kept #17 Provenance badge (GitLab #17)",
        "Project found 2 open items",
    ]
    statuses = [(event.status, event.finding_count) for event in recorder.events]
    assert statuses == [("working", 0), ("working", 1), ("working", 2), ("done", 2)]
    assert all(event.link is None for event in recorder.events)


async def test_an_agent_that_finds_nothing_says_so_without_kept_lines() -> None:
    deps, recorder = make_deps(sources=ScriptedSources({"research": []}))

    await gather(deps, _job("research"))

    assert recorder.messages("research") == [
        "Research is searching arXiv",
        "Research found 0 new papers",
    ]


async def test_a_failing_source_reports_no_kept_lines() -> None:
    deps, recorder = make_deps(sources=ScriptedSources({"teaching": TimeoutError()}))

    findings, problem = await gather(deps, _job("teaching"))

    assert findings == []
    assert problem == "Teaching: TimeoutError"
    assert [event.status for event in recorder.events] == ["working", "error"]
