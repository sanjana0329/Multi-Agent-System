"""Dates for people: "Wed 16 Dec", "Mon 14 Dec, 09:30", "due in 2 days" (Europe/Berlin)."""

from datetime import date, datetime
from zoneinfo import ZoneInfo

BERLIN = ZoneInfo("Europe/Berlin")
WEEKDAYS = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")
MONTHS = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")


def format_day(day: date) -> str:
    """A calendar date like "Wed 16 Dec"."""
    return f"{WEEKDAYS[day.weekday()]} {day.day} {MONTHS[day.month - 1]}"


def berlin_date(moment: datetime) -> date:
    """The Berlin calendar day of a timezone-aware moment."""
    return _require_aware(moment).astimezone(BERLIN).date()


def format_day_time(moment: datetime) -> str:
    """A moment like "Mon 14 Dec, 09:30" in Berlin time."""
    local = _require_aware(moment).astimezone(BERLIN)
    return f"{format_day(local.date())}, {local:%H:%M}"


def format_due(due: date, *, today: date) -> str:
    """How far away a due date is: "due today", "due in 2 days", "1 day overdue"."""
    days = (due - today).days
    if days == 0:
        return "due today"
    if days == 1:
        return "due tomorrow"
    if days > 1:
        return f"due in {days} days"
    late = -days
    return f"{late} day{'s' if late > 1 else ''} overdue"


def _require_aware(moment: datetime) -> datetime:
    if moment.tzinfo is None or moment.utcoffset() is None:
        raise ValueError("Times must carry a timezone (Kyudo stores UTC, shows Berlin).")
    return moment
