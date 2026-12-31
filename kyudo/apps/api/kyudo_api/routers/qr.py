# Owner: M07 Anisha · Phase 1
"""QR intake HTTP endpoints: POST /api/qr/items and GET /api/qr/status (both public)."""

from typing import Annotated

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field

from kyudo_api.services.qr_intake import QrIntake

router = APIRouter(prefix="/api/qr", tags=["qr"])


class QrItemIn(BaseModel):
    """One audience item as typed on the phone."""

    text: str = Field(max_length=1000)


class QrItemOut(BaseModel):
    """Accepted or not, the friendly reason, and the slots still free."""

    accepted: bool
    reason: str | None
    remaining: int


class QrStatusOut(BaseModel):
    """Whether the intake is open and the places left, for the projector poster."""

    open: bool
    remaining: int


def get_qr_intake(request: Request) -> QrIntake:
    """The intake set up at start-up (app.state.qr_intake); switched off until it exists."""
    intake: QrIntake | None = getattr(request.app.state, "qr_intake", None)
    if intake is None:
        return QrIntake(False, lambda: 0, lambda: None, lambda _title: 0)
    return intake


@router.post("/items")
def submit_item(item: QrItemIn, intake: Annotated[QrIntake, Depends(get_qr_intake)]) -> QrItemOut:
    """Validate one audience item and, if accepted, add it to the board."""
    result = intake.submit(item.text)
    return QrItemOut(accepted=result.accepted, reason=result.reason, remaining=result.remaining)


@router.get("/status")
def status(intake: Annotated[QrIntake, Depends(get_qr_intake)]) -> QrStatusOut:
    """Open or not, and how many places are left (the poster asks every few seconds)."""
    current = intake.status()
    return QrStatusOut(open=current.open, remaining=current.remaining)
