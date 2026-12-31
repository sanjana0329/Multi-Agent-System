"""Dates for people: "Wed 16 Dec", "due in 2 days", always Europe/Berlin."""

from datetime import UTC, date, datetime

import pytest

from kyudo_api.util.format import berlin_date, format_day, format_day_time, format_due

MON_14_DEC = date(2026, 12, 14)


def test_format_day_reads_like_a_calendar() -> None:
    assert format_day(date(2026, 12, 16)) == "Wed 16 Dec"
    assert format_day(date(2027, 2, 4)) == "Thu 4 Feb"


def test_format_day_time_is_in_berlin_time() -> None:
    assert format_day_time(datetime(2026, 12, 14, 8, 30, tzinfo=UTC)) == "Mon 14 Dec, 09:30"


def test_format_day_time_refuses_a_naive_time() -> None:
    with pytest.raises(ValueError, match="timezone"):
        format_day_time(datetime(2026, 12, 14, 8, 30))  # noqa: DTZ001


def test_berlin_date_uses_the_berlin_calendar_day() -> None:
    late_sunday_utc = datetime(2026, 12, 13, 23, 30, tzinfo=UTC)
    assert berlin_date(late_sunday_utc) == MON_14_DEC


@pytest.mark.parametrize(
    ("due", "expected"),
    [
        (date(2026, 12, 14), "due today"),
        (date(2026, 12, 15), "due tomorrow"),
        (date(2026, 12, 16), "due in 2 days"),
        (date(2026, 12, 13), "1 day overdue"),
        (date(2026, 12, 11), "3 days overdue"),
    ],
)
def test_format_due_counts_calendar_days(due: date, expected: str) -> None:
    assert format_due(due, today=MON_14_DEC) == expected
