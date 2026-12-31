"""The group's people for the web app, so screens show names instead of ids."""

from fastapi.testclient import TestClient

from tests.routers.test_auth import make_app
from tests.services.fakes import DEMO_LOGIN


def test_a_signed_in_person_gets_the_people_of_their_group() -> None:
    client = TestClient(make_app())
    client.post("/api/auth/login", json=DEMO_LOGIN)

    response = client.get("/api/people")

    assert response.status_code == 200
    people = response.json()
    assert [p["id"] for p in people] == ["P1", "P2", "P3", "P4", "P5"]
    assert people[2] == {
        "id": "P3",
        "display_name": "Anna Müller",
        "role": "thesis_student",
        "email": "anna.mueller@example.org",
    }


def test_without_signing_in_nobody_sees_the_people() -> None:
    response = TestClient(make_app()).get("/api/people")

    assert (response.status_code, response.json()) == (
        401,
        {"detail": "Please sign in to use Kyudo."},
    )
