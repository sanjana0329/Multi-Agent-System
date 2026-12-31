"""Every LLM call goes through the pseudonymiser: no names or e-mails reach the model."""

from pydantic import BaseModel

from kyudo_api.config import Settings
from kyudo_api.graph.sources import group_people
from kyudo_api.llm.fake import FakeBackend
from kyudo_api.llm.masking import people_masker
from kyudo_api.llm.router import ChatMessage, build_router

MINUTES = "Anna Müller: send the abstract draft to Clara Weber (anna.mueller@example.org)"


class Line(BaseModel):
    text: str
    owner: str


async def test_the_model_sees_only_placeholders_and_the_answer_gets_the_names_back() -> None:
    backend = FakeBackend({"agenda": {"text": "P3 sends the abstract to P1", "owner": "P3"}})
    router = build_router(
        Settings(_env_file=None, llm_mode="fake"),
        backend=backend,
        masker=people_masker(group_people()),
    )

    answer = await router.complete_structured(
        [ChatMessage("user", MINUTES)], Line, purpose="agenda", run_id="run-1"
    )

    sent = " ".join(message.content for message in backend.calls[0].messages)
    assert "Anna" not in sent and "Müller" not in sent and "Clara" not in sent
    assert "example.org" not in sent
    assert answer.text == "Anna Müller sends the abstract to Clara Weber"
    assert answer.owner == "Anna Müller"
