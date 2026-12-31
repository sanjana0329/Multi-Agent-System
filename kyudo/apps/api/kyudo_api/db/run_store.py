"""The run store on Postgres: runs, their events, drafts, decisions and the audit log."""

from typing import Any

from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from kyudo_api.contracts import Decision, Draft, Plan, RunEvent, RunState, RunSummary
from kyudo_api.db.models import Approval, AuditEntry, DraftRow, Group, Run, RunEventRow, utcnow
from kyudo_api.services.runs import RunRecord, UnknownGroupError


class SqlRunStore:
    """RunStore on the tables in db/models.py (one short transaction per call)."""

    def __init__(self, sessions: async_sessionmaker[AsyncSession]) -> None:
        """Use the process's session factory."""
        self._sessions = sessions

    async def create(self, goal: str, group_slug: str) -> RunSummary:
        """Store a new queued run in the group."""
        async with self._sessions() as session:
            group_id = await session.scalar(select(Group.id).where(Group.slug == group_slug))
            if group_id is None:
                raise UnknownGroupError(group_slug)
            run = Run(group_id=group_id, goal=goal, status="queued")
            session.add(run)
            await session.commit()
            return _summary(run)

    async def count_active(self) -> int:
        """Runs that are queued or running."""
        async with self._sessions() as session:
            active = Run.status.in_(("queued", "running"))
            return await session.scalar(select(func.count()).select_from(Run).where(active)) or 0

    async def recent(self, group_slug: str, limit: int) -> list[RunSummary]:
        """The group's newest runs first."""
        query = (
            select(Run)
            .join(Group, Run.group_id == Group.id)
            .where(Group.slug == group_slug)
            .order_by(Run.created_at.desc())
            .limit(limit)
        )
        async with self._sessions() as session:
            runs = await session.scalars(query)
            return [_summary(run) for run in runs]

    async def get(self, run_id: str) -> RunRecord | None:
        """One run with its group and plan."""
        query = select(Run, Group.slug).join(Group, Run.group_id == Group.id)
        async with self._sessions() as session:
            row = (await session.execute(query.where(Run.id == run_id))).first()
        if row is None:
            return None
        run, slug = row
        plan = Plan.model_validate(run.plan) if run.plan else None
        return RunRecord(summary=_summary(run), group_slug=slug, plan=plan, error=run.error)

    async def set_status(self, run_id: str, status: RunState, *, error: str | None = None) -> None:
        """Move the run to a new state; done and failed also set the finish time."""
        values: dict[str, Any] = {"status": status, "error": error, "updated_at": utcnow()}
        if status in ("done", "failed"):
            values["finished_at"] = utcnow()
        await self._update(run_id, values)

    async def save_plan(self, run_id: str, plan: Plan) -> None:
        """Keep the Coordinator's plan."""
        await self._update(run_id, {"plan": plan.model_dump(mode="json"), "updated_at": utcnow()})

    async def save_draft(self, run_id: str, draft: Draft, checked: Draft) -> None:
        """Keep the draft before and after the check (a repeated save replaces both)."""
        content, checked_json = draft.model_dump(mode="json"), checked.model_dump(mode="json")
        statement = insert(DraftRow).values(run_id=run_id, content=content, checked=checked_json)
        statement = statement.on_conflict_do_update(
            index_elements=[DraftRow.run_id], set_={"content": content, "checked": checked_json}
        )
        async with self._sessions() as session:
            await session.execute(statement)
            await session.commit()

    async def checked_draft(self, run_id: str) -> Draft | None:
        """The checked draft, or None before the run reached approval."""
        query = select(DraftRow.checked).where(DraftRow.run_id == run_id)
        async with self._sessions() as session:
            checked = await session.scalar(query)
        return Draft.model_validate(checked) if checked else None

    async def decide(self, run_id: str, decisions: list[Decision]) -> bool:
        """Store the decisions only if this call moves the run out of awaiting_approval."""
        waiting = (Run.id == run_id, Run.status == "awaiting_approval")
        async with self._sessions() as session:
            moved = await session.execute(
                update(Run).where(*waiting).values(status="running", updated_at=utcnow())
            )
            if moved.rowcount != 1:  # type: ignore[attr-defined]  # an UPDATE gives a CursorResult
                await session.rollback()
                return False
            session.add_all(
                Approval(run_id=run_id, item_id=d.id, decision=d.decision, text=d.text)
                for d in decisions
            )
            await session.commit()
            return True

    async def decisions(self, run_id: str) -> list[Decision]:
        """The decisions in the order they were given."""
        query = select(Approval).where(Approval.run_id == run_id).order_by(Approval.created_at)
        async with self._sessions() as session:
            rows = await session.scalars(query)
            return [
                Decision.model_validate({"id": r.item_id, "decision": r.decision, "text": r.text})
                for r in rows
            ]

    async def mark_sent(self, run_id: str, item_ids: list[str]) -> None:
        """Stamp the send time on approved items that went out (once)."""
        if not item_ids:
            return
        not_yet = (
            Approval.run_id == run_id,
            Approval.item_id.in_(item_ids),
            Approval.sent_at.is_(None),
        )
        async with self._sessions() as session:
            await session.execute(update(Approval).where(*not_yet).values(sent_at=utcnow()))
            await session.commit()

    async def add_event(self, event: RunEvent) -> int:
        """Keep one event; its row id is its sequence number."""
        row = RunEventRow(**event.model_dump())
        async with self._sessions() as session:
            session.add(row)
            await session.commit()
            return row.id

    async def events_after(self, run_id: str, after: int) -> list[tuple[int, RunEvent]]:
        """The run's events after a sequence number, oldest first."""
        query = (
            select(RunEventRow)
            .where(RunEventRow.run_id == run_id, RunEventRow.id > after)
            .order_by(RunEventRow.id)
        )
        async with self._sessions() as session:
            rows = await session.scalars(query)
            return [(row.id, _event(row)) for row in rows]

    async def audit(self, action: str, run_id: str | None, details: dict[str, Any]) -> None:
        """Write one audit-log entry."""
        async with self._sessions() as session:
            session.add(AuditEntry(action=action, run_id=run_id, details=details))
            await session.commit()

    async def _update(self, run_id: str, values: dict[str, Any]) -> None:
        async with self._sessions() as session:
            await session.execute(update(Run).where(Run.id == run_id).values(**values))
            await session.commit()


def _summary(run: Run) -> RunSummary:
    return RunSummary.model_validate(
        {"id": run.id, "goal": run.goal, "status": run.status, "created_at": run.created_at}
    )


def _event(row: RunEventRow) -> RunEvent:
    return RunEvent.model_validate(
        {
            "run_id": row.run_id,
            "agent": row.agent,
            "status": row.status,
            "message": row.message,
            "finding_count": row.finding_count,
            "at": row.at,
            "link": row.link,
        }
    )
