# Owner: M08 Shweta · Phase 1
"""Pseudonymiser: hide names, e-mails and matriculation numbers before the LLM sees them."""

import re
from dataclasses import dataclass

from kyudo_api.contracts import Person

# Name parts that are also everyday English words. Alone they are left as they are
# ("I will send it" must stay readable) and are masked only inside the full name
# ("Felix Will"). Trade-off: "Will said ..." alone is not masked; the first name and
# the full name still are, which is how the group writes about people.
_COMMON_WORDS = frozenset({"will", "may", "mark", "bill", "grant", "rose", "april", "june"})

# Any e-mail address, not only the group's: outside text can mention anyone.
_EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")


# A matriculation number only when it is labelled, so room numbers and years stay.
_MATRICULATION = re.compile(
    r"(?P<label>\b(?:matr\.|matriculation number)\s*)(?P<number>\d+)\b", re.IGNORECASE
)


# German letters and the two ways people type them without a German keyboard.
_UMLAUT_SPELLINGS = (
    str.maketrans({"ä": "ae", "ö": "oe", "ü": "ue", "Ä": "Ae", "Ö": "Oe", "Ü": "Ue", "ß": "ss"}),
    str.maketrans({"ä": "a", "ö": "o", "ü": "u", "Ä": "A", "Ö": "O", "Ü": "U", "ß": "s"}),
)


def _spellings(name: str) -> set[str]:
    """Return the name plus its spellings without umlauts: 'Müller', 'Mueller', 'Muller'."""
    return {name, *(name.translate(table) for table in _UMLAUT_SPELLINGS)}


def _whole_words(words: list[str]) -> re.Pattern[str]:
    """Match any of the words, in any case, as a whole word or with a German possessive 's'.

    German writes the possessive without an apostrophe ("Annas Arbeit"); the 's' is
    left in the text, so "Annas" becomes "P3s" and comes back as "Anna Müllers".
    Longest words first, so "Anna Müller" wins over "Anna" and "Müller".
    """
    alternatives = "|".join(re.escape(word) for word in sorted(words, key=len, reverse=True))
    return re.compile(rf"\b(?:{alternatives})(?=s?\b)", re.IGNORECASE)


def _standalone(placeholders: list[str]) -> re.Pattern[str]:
    """Match placeholders standing on their own (any case, with a possessive 's').

    A placeholder joined to a word by '-' or '_' is part of an id, not a person: the fact id
    "thesis-p5-outline" stays as it is, so the Evidence Checker still finds the fact.
    """
    alternatives = "|".join(re.escape(p) for p in sorted(placeholders, key=len, reverse=True))
    return re.compile(rf"(?<![\w-])(?:{alternatives})(?=s?(?![\w-]))", re.IGNORECASE)


def _placeholder_for(original: str, kind: str, mapping: dict[str, str]) -> str:
    """Return the placeholder already used for this value, or the next free one (EMAIL_1, ...)."""
    for placeholder, known in mapping.items():
        if known == original and placeholder.startswith(f"{kind}_"):
            return placeholder
    number = sum(1 for placeholder in mapping if placeholder.startswith(f"{kind}_")) + 1
    placeholder = f"{kind}_{number}"
    mapping[placeholder] = original
    return placeholder


@dataclass
class Masked:
    """Masked text plus the placeholder-to-original mapping."""

    text: str
    mapping: dict[str, str]


class Pseudonymiser:
    """Masks group members, any e-mail and labelled matriculation numbers, and restores them."""

    def __init__(self, people: list[Person]) -> None:
        """Build the name patterns from the group's people."""
        self._person_by_name: dict[str, Person] = {}
        spellings: set[str] = set()
        for person in people:
            parts = [
                part for part in person.display_name.split() if part.casefold() not in _COMMON_WORDS
            ]
            for name in [person.display_name, *parts]:
                for spelling in _spellings(name):
                    spellings.add(spelling)
                    self._person_by_name.setdefault(spelling.casefold(), person)
        self._names = _whole_words(list(spellings))

    def mask(self, text: str) -> Masked:
        """Replace personal data with stable placeholders."""
        mapping: dict[str, str] = {}
        text = _EMAIL.sub(lambda match: _placeholder_for(match.group(0), "EMAIL", mapping), text)
        text = _MATRICULATION.sub(
            lambda match: (
                match.group("label") + _placeholder_for(match.group("number"), "MATR", mapping)
            ),
            text,
        )
        if self._person_by_name:
            text = self._names.sub(lambda match: self._person_id(match.group(0), mapping), text)
        return Masked(text=text, mapping=mapping)

    def _person_id(self, name: str, mapping: dict[str, str]) -> str:
        """Return the person's id; unmask restores the name as written in the group list."""
        person = self._person_by_name[name.casefold()]
        mapping[person.id] = person.display_name
        return person.id

    def unmask(self, text: str, mapping: dict[str, str]) -> str:
        """Put the originals back, also when the LLM changed a placeholder's case."""
        if not mapping:
            return text
        original_by_placeholder = {
            placeholder.casefold(): original for placeholder, original in mapping.items()
        }
        pattern = _standalone(list(mapping))
        return pattern.sub(lambda match: original_by_placeholder[match.group(0).casefold()], text)
