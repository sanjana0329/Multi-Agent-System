"""QR intake: what the audience may add to the agenda on stage, and how many items."""

import logging

import pytest
from fastapi.testclient import TestClient

from kyudo_api.main import create_app
from kyudo_api.services.qr_intake import IntakeResult, QrIntake, QrStatus, validate_item

AGENDA_IDEAS = [
    "Discuss the VSR reading list",
    "Plan the poster for P3's thesis",
    "Review open GitLab issues",
    "Agree on the seminar slots",
    "Share the Kyudo demo feedback",
    "Book a room for the retreat",
]


class FakeBoard:
    """Stands in for the Redis counter and GitLab: remembers accepted titles."""

    def __init__(self, already_accepted: int = 0) -> None:
        self.accepted = already_accepted
        self.issue_titles: list[str] = []

    def count_accepted(self) -> int:
        return self.accepted

    def record_accepted(self) -> None:
        self.accepted += 1

    def create_issue(self, title: str) -> int:
        self.issue_titles.append(title)
        return 100 + len(self.issue_titles)

    def intake(self, enabled: bool = True) -> QrIntake:
        return QrIntake(enabled, self.count_accepted, self.record_accepted, self.create_issue)


@pytest.mark.parametrize(
    ("text", "reason"),
    [
        (
            "Ask p3@example.org about the poster",
            "Please leave out e-mail addresses – no personal data on stage.",
        ),
        (
            "Slides are at https://example.org/talk",
            "Please leave out links – just describe the topic.",
        ),
        ("See www.example.org for details", "Please leave out links – just describe the topic."),
        ("See example.org/talk now", "Please leave out links – just describe the topic."),
        ("visit kyudo.dev today", "Please leave out links – just describe the topic."),
        ("ftp://host/x", "Please leave out links – just describe the topic."),
    ],
)
def test_text_with_an_email_or_url_is_refused_with_a_friendly_reason(
    text: str, reason: str
) -> None:
    result = validate_item(text)
    assert result.accepted is False
    assert result.reason == reason


@pytest.mark.parametrize(
    ("text", "reason"),
    [
        ("  hi   ", "A little longer, please – at least 5 characters."),
        ("x" * 141, "Please keep it short – 140 characters at most."),
    ],
)
def test_text_must_be_5_to_140_characters_after_cleaning_whitespace(text: str, reason: str) -> None:
    result = validate_item(text)
    assert result.accepted is False
    assert result.reason == reason


@pytest.mark.parametrize("text", ["Call me at +49 371 531-12345", "Ring 0371 / 531 12345 later"])
def test_text_with_a_phone_number_is_refused(text: str) -> None:
    result = validate_item(text)
    assert result.accepted is False
    assert result.reason == "Please leave out phone numbers – no personal data on stage."


@pytest.mark.parametrize(
    "text",
    [
        "Review the 2026 roadmap",
        "Plan WS 2026/27 seminar",
        "Room 1/336 at 14:00",
        "Meet at 14:00-16:00 on 14.12.2026",
        "Room 1/336, 2026-12-14",
    ],
)
def test_years_rooms_times_and_dates_are_not_mistaken_for_phone_numbers(text: str) -> None:
    assert validate_item(text).accepted is True


@pytest.mark.parametrize("text", ["Check slides.pdf and v2.0 notes", "e.g. the reading list"])
def test_file_names_and_abbreviations_are_not_mistaken_for_links(text: str) -> None:
    assert validate_item(text).accepted is True


@pytest.mark.parametrize("text", ["This talk is SHIT", "what a damn idiot"])
def test_text_with_a_blocked_word_is_refused(text: str) -> None:
    result = validate_item(text)
    assert result.accepted is False
    assert result.reason == "Let's keep it friendly – please rephrase."


def test_blocked_words_only_match_whole_words() -> None:
    assert validate_item("Assess the class schedule").accepted is True


def test_extra_whitespace_does_not_count_towards_the_length() -> None:
    padded = "   Discuss    the   " + "x" * 125 + "   "
    assert validate_item(padded).accepted is True


def test_five_items_are_accepted_and_the_sixth_is_refused() -> None:
    intake = FakeBoard().intake()
    results = [intake.submit(idea) for idea in AGENDA_IDEAS]
    assert [r.remaining for r in results[:5]] == [4, 3, 2, 1, 0]
    assert all(r.accepted for r in results[:5])
    assert results[5] == IntakeResult(False, "Thanks – the board is full for this demo.", 0)


def test_disabled_intake_refuses_everything() -> None:
    board = FakeBoard()
    result = board.intake(enabled=False).submit("Discuss the VSR reading list")
    assert result == IntakeResult(False, "Audience items are switched off right now.", 0)
    assert board.accepted == 0
    assert board.issue_titles == []


def test_create_issue_is_called_exactly_once_per_accepted_item() -> None:
    board = FakeBoard(already_accepted=3)
    intake = board.intake()
    intake.submit("  Plan the   poster for P3's thesis ")
    intake.submit("Mail p3@example.org")
    intake.submit("Review open GitLab issues")
    intake.submit("Agree on the seminar slots")
    assert board.issue_titles == ["Plan the poster for P3's thesis", "Review open GitLab issues"]
    assert board.accepted == 5


def test_refused_text_keeps_its_slot_free() -> None:
    result = FakeBoard(already_accepted=2).intake().submit("Call +49 371 531-12345")
    assert result.accepted is False
    assert result.remaining == 3


def test_logs_the_outcome_but_never_the_submitted_text(caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.INFO, logger="kyudo.qr_intake")
    intake = FakeBoard().intake()
    intake.submit("Mail p3@example.org please")
    intake.submit("Discuss the VSR reading list")
    assert [r.getMessage() for r in caplog.records] == [
        "qr_item refused reason='Please leave out e-mail addresses – no personal data on stage.'",
        "qr_item accepted remaining=4",
    ]


def client_for(board: FakeBoard, enabled: bool = True) -> TestClient:
    app = create_app(start_stores=False)
    app.state.qr_intake = board.intake(enabled)
    return TestClient(app)


def test_router_returns_200_with_the_result_shape() -> None:
    board = FakeBoard()
    response = client_for(board).post("/api/qr/items", json={"text": "Review open GitLab issues"})
    assert response.status_code == 200
    assert response.json() == {"accepted": True, "reason": None, "remaining": 4}
    assert board.issue_titles == ["Review open GitLab issues"]


def test_router_refuses_everything_until_the_intake_is_set_up() -> None:
    client = TestClient(create_app(start_stores=False))
    response = client.post("/api/qr/items", json={"text": "Review open GitLab issues"})
    assert response.status_code == 200
    assert response.json() == {
        "accepted": False,
        "reason": "Audience items are switched off right now.",
        "remaining": 0,
    }


def test_status_says_whether_the_intake_is_open_and_how_many_places_are_left() -> None:
    assert FakeBoard(already_accepted=2).intake().status() == QrStatus(open=True, remaining=3)
    assert FakeBoard(already_accepted=7).intake().status() == QrStatus(open=True, remaining=0)
    assert FakeBoard().intake(enabled=False).status() == QrStatus(open=False, remaining=0)


def test_status_route_answers_the_projector_without_sign_in() -> None:
    board = FakeBoard(already_accepted=1)
    response = client_for(board).get("/api/qr/status")
    assert response.status_code == 200
    assert response.json() == {"open": True, "remaining": 4}


def test_status_route_is_closed_until_the_intake_is_set_up() -> None:
    response = TestClient(create_app(start_stores=False)).get("/api/qr/status")
    assert response.json() == {"open": False, "remaining": 0}
