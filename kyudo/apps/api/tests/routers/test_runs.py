"""The runs API exactly as the web app calls it (src/lib/api.ts), with in-memory stores."""

import asyncio

from fastapi.testclient import TestClient

from kyudo_api.contracts import RunEvent
from kyudo_api.llm.router import LlmCallRecord
from kyudo_api.main import create_app
from tests.graph.fakes import MONDAY_MORNING
from tests.services.fakes import (
    DEMO_LOGIN,
    MemoryEventStream,
    MemoryLlmCallLog,
    MemoryQueue,
    MemoryRunStore,
    with_memory_accounts,
)
from tests.services.test_runs import draft
from tests.services.test_why import ISSUE_14, RunGraphs

GOAL = "Prepare Thursday's group meeting"


class Api:
    """The app with memory stores and the demo professor signed in, plus the stores for checking."""

    def __init__(self) -> None:
        self.store, self.queue, self.stream = MemoryRunStore(), MemoryQueue(), MemoryEventStream()
        app = create_app(start_stores=False)
        app.state.run_store, app.state.job_queue = self.store, self.queue
        app.state.event_stream = self.stream
        self.graphs = RunGraphs()
        app.state.fuseki = self.graphs
        self.llm_calls = MemoryLlmCallLog()
        app.state.llm_calls = self.llm_calls
        with_memory_accounts(app)
        self.client = TestClient(app)
        self.client.post("/api/auth/login", json=DEMO_LOGIN).raise_for_status()

    def start(self) -> str:
        run_id: str = self.client.post("/api/runs", json={"goal": GOAL}).json()["id"]
        return run_id

    def waiting(self) -> str:
        run_id = self.start()

        async def reach_approval() -> None:
            await self.store.save_draft(run_id, draft(run_id), draft(run_id))
            await self.store.set_status(run_id, "awaiting_approval")
            for text in ("Research is searching arXiv", "Research found 2 new papers"):
                await self.store.add_event(
                    RunEvent(
                        run_id=run_id,
                        agent="research",
                        status="working",
                        message=text,
                        finding_count=0,
                        at=MONDAY_MORNING,
                    )
                )

        asyncio.run(reach_approval())
        return run_id


def test_starting_a_run_answers_with_its_id_and_queues_it_for_the_worker() -> None:
    api = Api()

    response = api.client.post("/api/runs", json={"goal": GOAL})

    assert response.status_code == 201
    body = response.json()
    assert (body["goal"], body["status"]) == (GOAL, "queued")
    assert api.queue.jobs == [("start_run", body["id"])]


def test_a_refusal_comes_back_as_a_plain_sentence_the_web_app_can_show() -> None:
    response = Api().client.post("/api/runs", json={"goal": "hi"})

    assert response.status_code == 422
    assert response.json() == {"detail": "Please describe the goal in 3 to 500 characters."}


def test_the_list_shows_the_newest_run_first_and_a_run_shows_its_plan_once_made() -> None:
    api = Api()
    first, second = api.start(), api.start()

    assert [run["id"] for run in api.client.get("/api/runs").json()] == [second, first]
    assert api.client.get(f"/api/runs/{first}").json()["plan"] is None


def test_an_unknown_run_is_a_404_with_a_message() -> None:
    response = Api().client.get("/api/runs/run-000000000000")

    assert response.status_code == 404
    assert response.json() == {"detail": "There is no run with this id."}


def test_the_draft_is_a_409_until_the_run_waits_for_approval() -> None:
    api = Api()
    run_id = api.start()

    assert api.client.get(f"/api/runs/{run_id}/draft").status_code == 409


def test_decisions_are_taken_once() -> None:
    api = Api()
    run_id = api.waiting()
    decisions = {
        "decisions": [{"id": "e1", "decision": "approve"}, {"id": "e2", "decision": "reject"}]
    }

    first = api.client.post(f"/api/runs/{run_id}/decisions", json=decisions)
    second = api.client.post(f"/api/runs/{run_id}/decisions", json=decisions)

    assert first.json() == {"approved": ["e1"], "rejected": ["e2"]}
    assert second.status_code == 409
    assert ("resume_run", run_id) in api.queue.jobs


def test_events_stream_the_history_then_end_and_a_reconnect_gets_only_what_it_missed() -> None:
    api = Api()
    run_id = api.waiting()

    with api.client.stream("GET", f"/api/runs/{run_id}/events") as response:
        everything = "".join(response.iter_text())
    with api.client.stream(
        "GET", f"/api/runs/{run_id}/events", headers={"Last-Event-ID": "1"}
    ) as response:
        missed = "".join(response.iter_text())

    assert response.headers["content-type"].startswith("text/event-stream")
    assert "id: 1\nevent: run_event" in everything and "id: 2\n" in everything
    assert everything.endswith("event: end\ndata: {}\n\n")
    assert "id: 1\n" not in missed and "Research found 2 new papers" in missed


def test_a_run_id_with_odd_characters_is_refused() -> None:
    assert Api().client.get("/api/runs/run%20%3Cscript%3E").status_code == 422


def test_why_answers_with_the_sources_of_one_line_as_the_why_panel_reads_them() -> None:
    api = Api()
    run_id = api.waiting()
    api.graphs.add(run_id, ISSUE_14.model_copy(update={"id": "14"}))

    response = api.client.get(f"/api/runs/{run_id}/provenance/a1")

    assert response.status_code == 200
    assert response.json() == [
        {
            "fact_id": "14",
            "source_url": "https://gitlab.example.org/vsr-demo/kyudo-demo/-/issues/14",
            "source_label": "GitLab #14",
            "agent": "project",
            "retrieved_at": "2026-12-14T08:30:00Z",
            "confidence": 1.0,
            "verification": "not_checked",
        }
    ]


def test_the_graph_view_gets_the_runs_facts_and_sources() -> None:
    api = Api()
    run_id = api.start()
    api.graphs.add(run_id, ISSUE_14)

    elements = api.client.get(f"/api/runs/{run_id}/graph").json()

    assert [node["id"] for node in elements["nodes"]] == [
        "gitlab-issue-14",
        "src-gitlab.example.org",
    ]
    assert elements["edges"][0]["label"] == "wasDerivedFrom"


def test_why_and_the_graph_need_a_signed_in_person_and_a_plain_line_id() -> None:
    api = Api()
    run_id = api.waiting()

    assert api.client.get(f"/api/runs/{run_id}/provenance/a1%3Cx").status_code == 422
    api.client.post("/api/auth/logout")
    assert api.client.get(f"/api/runs/{run_id}/provenance/a1").status_code == 401
    assert api.client.get(f"/api/runs/{run_id}/graph").status_code == 401


def test_the_behind_the_scenes_panel_lists_the_runs_llm_calls_for_signed_in_people() -> None:
    api = Api()
    run_id = api.start()
    asyncio.run(
        api.llm_calls.record(
            LlmCallRecord(
                run_id=run_id,
                purpose="meeting_agenda",
                endpoint="saia",
                model="qwen3.5-397b-a17b",
                ok=True,
                attempts=1,
                latency_ms=2140,
                error=None,
                at=MONDAY_MORNING,
                request_preview="Open action item of P3: send the abstract draft to P1.",
            )
        )
    )

    panel = api.client.get(f"/api/runs/{run_id}/llm").json()

    assert [(c["task"], c["agent"], c["endpoint"]) for c in panel["calls"]] == [
        ("Writing the agenda", "meeting", "saia")
    ]
    assert panel["calls"][0]["request_preview"].startswith("Open action item of P3")
    assert panel["saia_limit_per_minute"] == 10
    assert api.client.get("/api/runs/run-unknown/llm").status_code == 404
    api.client.post("/api/auth/logout")
    assert api.client.get(f"/api/runs/{run_id}/llm").status_code == 401


def test_a_fact_chosen_in_the_graph_answers_with_its_source() -> None:
    api = Api()
    run_id = api.start()
    api.graphs.add(run_id, ISSUE_14)

    proof = api.client.get(f"/api/runs/{run_id}/facts/gitlab-issue-14/provenance")

    assert proof.status_code == 200
    assert proof.json()["source_url"] == ISSUE_14.source_url
    assert api.client.get(f"/api/runs/{run_id}/facts/gitlab-issue-99/provenance").status_code == 404
    assert api.client.get(f"/api/runs/{run_id}/facts/a%20b/provenance").status_code == 422
