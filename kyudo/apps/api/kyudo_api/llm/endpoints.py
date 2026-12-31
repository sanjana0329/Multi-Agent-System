"""LLM endpoints and the VSR time window.

SAIA (GWDG) is always available within its rate limits; the VSR group server may only be
used inside an agreed daily window (Europe/Berlin), with per-date exceptions for pitch days.
"""

import re
from datetime import datetime, time
from zoneinfo import ZoneInfo

BERLIN = ZoneInfo("Europe/Berlin")
_WINDOW = re.compile(r"^\s*(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})\s*$")


def _parse_window(text: str, setting: str) -> tuple[time, time]:
    """Parse 'HH:MM-HH:MM' or raise a ValueError naming the setting."""
    match = _WINDOW.match(text)
    if not match:
        raise ValueError(f"{setting} must look like '18:00-20:00', got {text!r}")
    h1, m1, h2, m2 = (int(g) for g in match.groups())
    try:
        return time(h1, m1), time(h2, m2)
    except ValueError as exc:
        raise ValueError(f"{setting} has an impossible time: {text!r}") from exc


def _exception_for(day: str, exceptions: str) -> str | None:
    """Window for one date from 'YYYY-MM-DD=HH:MM-HH:MM,...', if listed."""
    for entry in filter(None, (e.strip() for e in exceptions.split(","))):
        date_text, sep, window = entry.partition("=")
        if not sep:
            raise ValueError(f"VSR_WINDOW_EXCEPTIONS entry needs 'date=window', got {entry!r}")
        if date_text.strip() == day:
            return window.strip()
    return None


def vsr_window_open(now: datetime, window: str, exceptions: str) -> bool:
    """True if `now` lies inside today's VSR window (Berlin time); end time is exclusive."""
    local = now.astimezone(BERLIN)
    special = _exception_for(local.date().isoformat(), exceptions)
    text = special if special is not None else window
    if not text.strip():
        return False
    start, end = _parse_window(text, "VSR_WINDOW_EXCEPTIONS" if special else "VSR_WINDOW")
    current = local.time().replace(tzinfo=None)
    if start <= end:
        return start <= current < end
    return current >= start or current < end
