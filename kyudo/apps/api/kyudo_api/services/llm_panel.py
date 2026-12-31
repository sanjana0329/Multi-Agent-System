"""The "behind the scenes" panel: every LLM call of a run, and the limits it runs under.

The worker records each call in llm_calls (usage plus a short, already masked preview of
the request). The panel reads them back for one run, adds SAIA's budget for the last
minute (all runs share one API key) and whether the VSR server may be used right now.
"""

from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Protocol, get_args

from kyudo_api.contracts import LlmCallView, LlmEndpoint, LlmPanel, RunAgentName
from kyudo_api.llm.endpoints import vsr_window_open
from kyudo_api.llm.limits import Limits
from kyudo_api.llm.router import LlmCallRecord
from kyudo_api.services.runs import RunStore, run_detail

# What each LLM purpose is for, in words for the projector, and the agent that asks.
TASKS: dict[str, tuple[str, RunAgentName]] = {
    "coordinator_plan": ("Planning the goal", "coordinator"),
    "meeting_agenda": ("Writing the agenda", "meeting"),
    "communication_emails": ("Drafting the e-mails", "communication"),
}
ENDPOINTS: tuple[str, ...] = get_args(LlmEndpoint)


@dataclass(frozen=True)
class VsrSetting:
    """When Kyudo may use the VSR server (empty window: not set up)."""

    window: str
    exceptions: str


class LlmCallLog(Protocol):
    """Reads the LLM usage records the worker wrote."""

    async def calls_for_run(self, run_id: str) -> list[LlmCallRecord]:
        """The run's calls, oldest first."""
        ...

    async def endpoint_attempts_since(self, endpoint: str, moment: datetime) -> int:
        """Tries sent to one server since a moment, over all runs."""
        ...


async def llm_panel(
    store: RunStore,
    log: LlmCallLog,
    run_id: str,
    *,
    group_slug: str,
    now: datetime,
    vsr: VsrSetting,
) -> LlmPanel:
    """The panel for one run of the user's group (404 for any other run)."""
    await run_detail(store, run_id, group_slug=group_slug)
    calls = [_view(call) for call in await log.calls_for_run(run_id)]
    used = await log.endpoint_attempts_since("saia", now - timedelta(minutes=1))
    window = vsr.window.strip()
    return LlmPanel(
        run_id=run_id,
        calls=[call for call in calls if call is not None],
        saia_used_last_minute=used,
        saia_limit_per_minute=Limits().per_minute,
        vsr_window=window or None,
        vsr_open_now=bool(window) and vsr_window_open(now, window, vsr.exceptions),
    )


def _view(call: LlmCallRecord) -> LlmCallView | None:
    """One call as the panel shows it; a record from an unknown server is left out."""
    if call.endpoint not in ENDPOINTS:
        return None
    task, agent = TASKS.get(call.purpose, (call.purpose.replace("_", " ").capitalize(), None))
    return LlmCallView.model_validate(
        {
            "task": task,
            "agent": agent,
            "endpoint": call.endpoint,
            "model": call.model,
            "ok": call.ok,
            "attempts": call.attempts,
            "latency_ms": call.latency_ms,
            "at": call.at,
            "request_preview": call.request_preview,
        }
    )
