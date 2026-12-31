"""When may Kyudo use the VSR server? Only inside its time window (Europe/Berlin)."""

from datetime import UTC, datetime
from zoneinfo import ZoneInfo

import pytest

from kyudo_api.llm.endpoints import vsr_window_open

BERLIN = ZoneInfo("Europe/Berlin")


@pytest.mark.parametrize(
    ("hour", "minute", "expected"),
    [(17, 59, False), (18, 0, True), (19, 30, True), (20, 0, False)],
)
def test_window_is_open_from_start_until_just_before_end(
    hour: int, minute: int, expected: bool
) -> None:
    now = datetime(2026, 12, 14, hour, minute, tzinfo=BERLIN)
    assert vsr_window_open(now, "18:00-20:00", "") is expected


def test_window_uses_berlin_time_even_when_now_is_utc() -> None:
    now = datetime(2026, 12, 14, 17, 30, tzinfo=UTC)  # 18:30 in Berlin (CET)
    assert vsr_window_open(now, "18:00-20:00", "")


def test_pitch_day_exception_replaces_the_normal_window() -> None:
    exceptions = "2027-02-04=09:00-11:00"
    pitch_morning = datetime(2027, 2, 4, 9, 15, tzinfo=BERLIN)
    pitch_evening = datetime(2027, 2, 4, 18, 30, tzinfo=BERLIN)
    assert vsr_window_open(pitch_morning, "18:00-20:00", exceptions)
    assert not vsr_window_open(pitch_evening, "18:00-20:00", exceptions)


def test_window_may_cross_midnight() -> None:
    late = datetime(2026, 12, 14, 23, 30, tzinfo=BERLIN)
    early = datetime(2026, 12, 15, 1, 30, tzinfo=BERLIN)
    noon = datetime(2026, 12, 15, 12, 0, tzinfo=BERLIN)
    assert vsr_window_open(late, "22:00-02:00", "")
    assert vsr_window_open(early, "22:00-02:00", "")
    assert not vsr_window_open(noon, "22:00-02:00", "")


def test_empty_window_means_vsr_is_never_used() -> None:
    assert not vsr_window_open(datetime(2026, 12, 14, 19, 0, tzinfo=BERLIN), "", "")


def test_badly_written_window_is_a_clear_error() -> None:
    with pytest.raises(ValueError, match="VSR_WINDOW"):
        vsr_window_open(datetime(2026, 12, 14, 19, 0, tzinfo=BERLIN), "6pm to 8pm", "")
