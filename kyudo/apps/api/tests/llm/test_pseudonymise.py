"""Pseudonymiser: no personal data leaves our server, and the originals come back."""

import pytest

from kyudo_api.contracts import Person
from kyudo_api.llm.pseudonymise import Pseudonymiser
from kyudo_api.util.fixtures import load_fixture

SENTENCES = [
    "Anna Müller's abstract is due Fri 18 Dec.",
    "Clara Weber asked Jonas Becker to review the SSE fix.",
    "Send the draft to lena.schmidt@example.org and clara.weber@example.org.",
    "Khushal Senghani will present on Thu 17 Dec in Room 1/B201.",
    "Anna Müller (Matr. 1234567) registered her thesis.",
    "Lena Schmidt's hours: matriculation number 7654321.",
    "Jonas Becker and Khushal Senghani meet Clara Weber on Thursday.",
    "Ask guest.speaker@uni.example.net if Lena Schmidt can join.",
    "No people here, just the year 2026 and Room 1234.",
    "Will Khushal Senghani send khushal.senghani@example.org the slides?",
]


def _group() -> list[Person]:
    return [Person.model_validate(p) for p in load_fixture("group.yaml")["people"]]


@pytest.fixture
def pseudonymiser() -> Pseudonymiser:
    return Pseudonymiser(_group())


@pytest.mark.parametrize("sentence", SENTENCES)
def test_mask_then_unmask_returns_the_original(pseudonymiser: Pseudonymiser, sentence: str) -> None:
    masked = pseudonymiser.mask(sentence)

    assert pseudonymiser.unmask(masked.text, masked.mapping) == sentence


@pytest.mark.parametrize("sentence", SENTENCES)
def test_no_name_or_email_from_the_group_survives_masking(
    pseudonymiser: Pseudonymiser, sentence: str
) -> None:
    masked_text = pseudonymiser.mask(sentence).text.casefold()

    for person in _group():
        name_parts = person.display_name.split()
        for private in [person.display_name, *name_parts, person.email]:
            assert private.casefold() not in masked_text


def test_full_name_with_possessive_becomes_person_id_and_back(pseudonymiser: Pseudonymiser) -> None:
    masked = pseudonymiser.mask("Anna Müller's abstract")

    assert masked.text == "P3's abstract"
    assert pseudonymiser.unmask(masked.text, masked.mapping) == "Anna Müller's abstract"


def test_first_name_or_surname_alone_becomes_the_same_person_id(
    pseudonymiser: Pseudonymiser,
) -> None:
    masked = pseudonymiser.mask("Jonas reviewed MÜLLER's draft; anna agreed with jonas.")

    assert masked.text == "P2 reviewed P3's draft; P3 agreed with P2."


def test_surname_that_is_a_common_word_is_masked_only_in_the_full_name() -> None:
    # Nobody in the demo group has such a surname, so this test brings its own person.
    felix = Person(id="P6", display_name="Felix Will", role="phd", email="felix.will@example.org")
    masked = Pseudonymiser([felix]).mask("Felix Will will present. Will it fit? Ask Felix.")

    assert masked.text == "P6 will present. Will it fit? Ask P6."


@pytest.mark.parametrize("llm_answer", ["P3 is on track.", "p3 is on track."])
def test_unmask_restores_placeholder_in_any_case(
    pseudonymiser: Pseudonymiser, llm_answer: str
) -> None:
    mapping = pseudonymiser.mask("Anna Müller").mapping

    assert pseudonymiser.unmask(llm_answer, mapping) == "Anna Müller is on track."


def test_unmask_restores_lowercased_email_placeholder(pseudonymiser: Pseudonymiser) -> None:
    mapping = pseudonymiser.mask("Write to x@example.org").mapping

    assert pseudonymiser.unmask("Write to email_1.", mapping) == "Write to x@example.org."


def test_matriculation_numbers_become_numbered_placeholders(pseudonymiser: Pseudonymiser) -> None:
    masked = pseudonymiser.mask(
        "Matr. 1234567 and matriculation number 7654321; again Matr. 1234567. Room 1234567."
    )

    assert masked.text == (
        "Matr. MATR_1 and matriculation number MATR_2; again Matr. MATR_1. Room 1234567."
    )
    assert masked.mapping == {"MATR_1": "1234567", "MATR_2": "7654321"}


def test_umlaut_written_without_dots_is_masked_too(pseudonymiser: Pseudonymiser) -> None:
    masked = pseudonymiser.mask("Anna Mueller and Herr Muller")

    assert masked.text == "P3 and Herr P3"


def test_name_inside_a_longer_word_stays(pseudonymiser: Pseudonymiser) -> None:
    masked = pseudonymiser.mask("Annabelle uses the Webern score.")

    assert masked.text == "Annabelle uses the Webern score."
    assert masked.mapping == {}


def test_german_possessive_without_apostrophe_is_masked_and_restored(
    pseudonymiser: Pseudonymiser,
) -> None:
    masked = pseudonymiser.mask("Annas Arbeit und Webers Notiz")

    assert masked.text == "P3s Arbeit und P1s Notiz"
    assert pseudonymiser.unmask(masked.text, masked.mapping) == (
        "Anna Müllers Arbeit und Clara Webers Notiz"
    )


def test_empty_group_still_masks_emails() -> None:
    masked = Pseudonymiser([]).mask("Ask Anna at a@example.org")

    assert masked.text == "Ask Anna at EMAIL_1"


def test_unknown_email_becomes_numbered_placeholder(pseudonymiser: Pseudonymiser) -> None:
    masked = pseudonymiser.mask("Ask max.mustermann@uni.example.net for the slides.")

    assert masked.text == "Ask EMAIL_1 for the slides."
    assert masked.mapping["EMAIL_1"] == "max.mustermann@uni.example.net"


def test_unmask_leaves_ids_that_contain_a_person_id_alone(pseudonymiser: Pseudonymiser) -> None:
    # The LLM cites facts by id; "thesis-p5-outline" must reach the Evidence Checker unchanged.
    mapping = pseudonymiser.mask("Khushal Senghani and Anna Müller").mapping
    answer = (
        '{"text": "P5: outline is late", "fact_ids": ["thesis-p5-outline", "thesis_p3_abstract"]}'
    )

    assert pseudonymiser.unmask(answer, mapping) == (
        '{"text": "Khushal Senghani: outline is late", '
        '"fact_ids": ["thesis-p5-outline", "thesis_p3_abstract"]}'
    )
