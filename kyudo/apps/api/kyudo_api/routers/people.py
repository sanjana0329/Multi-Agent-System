"""The people of the signed-in person's group, so screens show "Anna Müller" instead of "P3"."""

from fastapi import APIRouter

from kyudo_api.contracts import Person
from kyudo_api.db.seed import DEMO_GROUP
from kyudo_api.graph.sources import group_people
from kyudo_api.routers.auth import SignedIn

router = APIRouter(prefix="/api/people", tags=["people"])


@router.get("")
async def people(user: SignedIn) -> list[Person]:
    """The group's people with id, name, role and e-mail (only the demo group has a list yet)."""
    return group_people() if user.group_slug == DEMO_GROUP[0] else []
