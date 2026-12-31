# Owner: M07 Anisha · Phase 1
"""QR intake: validated audience items with a hard limit."""

import logging
import re
from collections.abc import Callable
from dataclasses import dataclass

log = logging.getLogger("kyudo.qr_intake")
MIN_LENGTH = 5
MAX_LENGTH = 140
EMAIL = re.compile(r"\S+@\S+\.\w+")
URL = re.compile(
    r"[a-z][a-z0-9+.-]*://"  # any scheme: http://, https://, ftp://
    r"|\bwww\."
    r"|\b[\w-]+\.(?:com|org|net|de|eu|edu|io|dev|app|ai|info|me|co|uk|gov|ly)\b",
    re.IGNORECASE,
)
DATE = re.compile(r"\b\d{1,2}\.\d{1,2}\.\d{2,4}\b|\b\d{4}-\d{1,2}-\d{1,2}\b")
DIGIT_RUN = re.compile(r"\+?\d[\d\s/().-]*\d")
PHONE_MIN_DIGITS = 7
BLOCKED_WORDS = frozenset(
    {"ass", "asshole", "bastard", "bitch", "crap", "damn", "fuck", "idiot", "shit", "stupid"}
)
WORD = re.compile(r"\w+")


def _clean(text: str) -> str:
    """Trim the edges and squeeze every run of whitespace into one space."""
    return " ".join(text.split())


def _has_phone_number(text: str) -> bool:
    """A run of 7+ digits (spaces, '/', '-', brackets allowed between them) looks like a phone.

    Dates (14.12.2026, 2026-12-14) are taken out first, so they never count as phones.
    """
    without_dates = DATE.sub(" ", text)
    return any(
        sum(ch.isdigit() for ch in run) >= PHONE_MIN_DIGITS
        for run in DIGIT_RUN.findall(without_dates)
    )


@dataclass(frozen=True)
class IntakeResult:
    """Whether an audience item was accepted, why not, and how many slots are left."""

    accepted: bool
    reason: str | None
    remaining: int


@dataclass(frozen=True)
class QrStatus:
    """What the projector poster shows: is the intake open, and how many places are left."""

    open: bool
    remaining: int


def validate_item(text: str) -> IntakeResult:
    """Check one audience item (length, no personal data, no links, blocked words)."""
    text = _clean(text)
    if len(text) < MIN_LENGTH:
        return IntakeResult(False, "A little longer, please – at least 5 characters.", 0)
    if len(text) > MAX_LENGTH:
        return IntakeResult(False, "Please keep it short – 140 characters at most.", 0)
    if EMAIL.search(text):
        return IntakeResult(
            False, "Please leave out e-mail addresses – no personal data on stage.", 0
        )
    if URL.search(text):
        return IntakeResult(False, "Please leave out links – just describe the topic.", 0)
    if _has_phone_number(text):
        return IntakeResult(False, "Please leave out phone numbers – no personal data on stage.", 0)
    if any(word in BLOCKED_WORDS for word in WORD.findall(text.lower())):
        return IntakeResult(False, "Let's keep it friendly – please rephrase.", 0)
    return IntakeResult(True, None, 0)


class QrIntake:
    """Accepts at most `limit` items per session and files each as a GitLab issue."""

    def __init__(
        self,
        enabled: bool,
        count_accepted: Callable[[], int],
        record_accepted: Callable[[], None],
        create_issue: Callable[[str], int],
        limit: int = 5,
    ) -> None:
        """Keep the injected counter, recorder and issue creator."""
        self._enabled = enabled
        self._count_accepted = count_accepted
        self._record_accepted = record_accepted
        self._create_issue = create_issue
        self._limit = limit

    def status(self) -> QrStatus:
        """Open or not, and the free places (never below zero)."""
        if not self._enabled:
            return QrStatus(open=False, remaining=0)
        return QrStatus(open=True, remaining=max(self._limit - self._count_accepted(), 0))

    def submit(self, text: str) -> IntakeResult:
        """Validate, check the limit, create the issue, and report remaining slots."""
        if not self._enabled:
            return _refused("Audience items are switched off right now.", 0)
        remaining = self._limit - self._count_accepted()
        if remaining <= 0:
            return _refused("Thanks – the board is full for this demo.", 0)
        checked = validate_item(text)
        if checked.reason is not None:
            return _refused(checked.reason, remaining)
        self._create_issue(_clean(text))
        self._record_accepted()
        log.info("qr_item accepted remaining=%d", remaining - 1)
        return IntakeResult(True, None, remaining - 1)


def _refused(reason: str, remaining: int) -> IntakeResult:
    """Log only the reason (never the submitted text) and build the refusal."""
    log.info("qr_item refused reason=%r", reason)
    return IntakeResult(False, reason, remaining)
