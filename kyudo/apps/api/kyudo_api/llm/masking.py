"""Connects the group's pseudonymiser to the LLM router (every prompt is masked)."""

from kyudo_api.contracts import Person
from kyudo_api.llm.pseudonymise import Pseudonymiser
from kyudo_api.llm.router import Masker


class PseudonymMasker:
    """The router's Masker, backed by the pseudonymiser for one group's people."""

    def __init__(self, pseudonymiser: Pseudonymiser) -> None:
        """Wrap a pseudonymiser built for the group."""
        self._pseudonymiser = pseudonymiser

    def mask(self, text: str) -> tuple[str, dict[str, str]]:
        """Names become person ids, e-mails and matriculation numbers become placeholders."""
        masked = self._pseudonymiser.mask(text)
        return masked.text, masked.mapping

    def unmask(self, text: str, mapping: dict[str, str]) -> str:
        """Put the originals back into the model's answer."""
        return self._pseudonymiser.unmask(text, mapping)


def people_masker(people: list[Person]) -> Masker:
    """The masker for a group: hides its members, any e-mail and matriculation numbers."""
    return PseudonymMasker(Pseudonymiser(people))
