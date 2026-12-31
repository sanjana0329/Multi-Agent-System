"""The Coordinator turns a goal into a plan: one LLM call, one retry, then the standard plan."""

from typing import Any

import pytest
from langgraph.types import Send

from kyudo_api.contracts import Plan, PlanTask
from kyudo_api.graph.nodes.coordinator import PURPOSE, coordinator, fan_out
from kyudo_api.graph.state import KyudoState
from kyudo_api.llm.errors import LlmRequestError
from tests.graph.fakes import MONDAY_MORNING, RUN_ID, make_deps, runtime


def _state(goal: str) -> KyudoState:
    return {"run_id": RUN_ID, "goal": goal, "group_id": "vsr-demo", "findings": [], "errors": []}


def _job(agent: str, instruction: str = "Look it up", **extra: Any) -> dict[str, Any]:
    return {"agent": agent, "instruction": instruction, **extra}


GOALS = [
    (
        "Prepare Thursday's group meeting",
        {
            "jobs": [_job("research"), _job("project"), _job("teaching"), _job("student")],
            "write_emails": True,
        },
        ["research", "project", "teaching", "student", "meeting", "communication"],
    ),
    (
        "Remind everyone about deadlines this week",
        {"jobs": [_job("teaching"), _job("student")], "write_emails": True},
        ["teaching", "student", "meeting", "communication"],
    ),
    (
        "What's new on P2's research topic?",
        {"jobs": [_job("research", keywords=["provenance"])], "write_emails": False},
        ["research", "meeting"],
    ),
    (
        "What's the status of project kyudo-demo?",
        {"jobs": [_job("project")], "write_emails": False},
        ["project", "meeting"],
    ),
    (
        "What is still open for P4?",
        {"jobs": [_job("project"), _job("teaching")], "write_emails": False},
        ["project", "teaching", "meeting"],
    ),
]


@pytest.mark.parametrize(("goal", "answer", "agents"), GOALS)
async def test_the_plan_follows_the_llm_answer_for_each_example_goal(
    goal: str, answer: dict[str, Any], agents: list[str]
) -> None:
    deps, recorder = make_deps({PURPOSE: answer})

    update = await coordinator(_state(goal), runtime(deps))

    plan: Plan = update["plan"]
    assert plan.goal == goal
    assert [task.agent for task in plan.tasks] == agents
    assert plan.created_at == MONDAY_MORNING
    assert recorder.messages("coordinator") == [
        "Coordinator is planning the goal",
        f"Coordinator planned {len(agents)} tasks for {len(agents)} agents",
    ]


async def test_the_prompt_has_today_and_the_meeting_but_no_names() -> None:
    deps, recorder = make_deps({PURPOSE: GOALS[0][1]})

    await coordinator(_state("Prepare Thursday's group meeting"), runtime(deps))

    sent = "\n".join(message.content for message in recorder.backend.calls[0].messages)
    assert "Mon 14 Dec 2026" in sent
    assert "Thu 17 Dec" in sent
    assert "P3 (thesis student)" in sent
    assert not any(person.display_name.split()[0] in sent for person in deps.people)


async def test_the_prompt_says_a_broad_review_uses_every_agent_and_reminds_people() -> None:
    # 15 Dec: for "Review all open tasks and deadlines before the winter break" the planner
    # skipped Research and set no e-mails, twice in a row.
    deps, recorder = make_deps({PURPOSE: GOALS[0][1]})

    await coordinator(
        _state("Review all open tasks and deadlines before the winter break"), runtime(deps)
    )

    sent = "\n".join(message.content for message in recorder.backend.calls[0].messages)
    assert "review open tasks and deadlines" in sent
    assert "uses all four agents" in sent
    assert "overdue" in sent


async def test_one_failed_answer_is_retried_once() -> None:
    deps, recorder = make_deps({PURPOSE: [LlmRequestError("not JSON"), GOALS[3][1]]})

    update = await coordinator(_state("What's the status of project kyudo-demo?"), runtime(deps))

    assert [task.agent for task in update["plan"].tasks] == ["project", "meeting"]
    assert len(recorder.backend.calls) == 2


@pytest.mark.parametrize(
    "answers",
    [
        [LlmRequestError("not JSON"), LlmRequestError("not JSON")],
        [{"jobs": [], "write_emails": False}],
    ],
)
async def test_without_a_usable_plan_the_standard_meeting_plan_is_used(answers: list[Any]) -> None:
    deps, recorder = make_deps({PURPOSE: answers})

    update = await coordinator(_state("Prepare Thursday's group meeting"), runtime(deps))

    assert [task.agent for task in update["plan"].tasks] == GOALS[0][2]
    assert recorder.messages("coordinator")[-1] == (
        "Coordinator used the standard meeting plan (no usable plan from the LLM)"
    )
    assert update["errors"]


async def test_an_agent_named_twice_gets_one_job_and_keeps_its_keywords() -> None:
    answer = {
        "jobs": [_job("research", keywords=["provenance"]), _job("research", "again")],
        "write_emails": False,
    }
    deps, _ = make_deps({PURPOSE: answer})

    update = await coordinator(_state("What's new on P2's research topic?"), runtime(deps))

    research = [task for task in update["plan"].tasks if task.agent == "research"]
    assert research == [
        PlanTask(
            agent="research", instruction="Look it up", parameters={"keywords": ["provenance"]}
        )
    ]


def test_fan_out_sends_one_job_to_each_collecting_agent_in_the_plan() -> None:
    tasks = [
        PlanTask(agent=agent, instruction="do it")
        for agent in ("project", "research", "meeting", "communication")
    ]
    state = _state("goal") | {"plan": Plan(goal="goal", tasks=tasks, created_at=MONDAY_MORNING)}

    sends = fan_out(state)

    assert sends == [
        Send("project", {"run_id": RUN_ID, "task": tasks[0]}),
        Send("research", {"run_id": RUN_ID, "task": tasks[1]}),
    ]


def test_fan_out_goes_straight_to_the_meeting_when_no_agent_collects() -> None:
    tasks = [PlanTask(agent="meeting", instruction="agenda")]
    state = _state("goal") | {"plan": Plan(goal="goal", tasks=tasks, created_at=MONDAY_MORNING)}

    assert fan_out(state) == "meeting"
