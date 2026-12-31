"""Conference catalogue: loading and checking conferences.yaml, and ranking by topic."""

from datetime import date
from pathlib import Path

import pytest
import yaml

from kyudo_api.paper_journey.conferences import Conference, filter_by_topic, load_conferences

# The real catalogue, checked by hand against each official call-for-papers page.
CATALOGUE = Path(__file__).parents[4] / "data" / "conferences.yaml"

# An invented venue for tests (example.org links); the real catalogue lives in data/.
EXAMPLE_ENTRY = """\
- name: Example Conference on Web Engineering
  acronym: EXWE
  url: https://example.org/exwe/
  cfp_url: https://example.org/exwe/cfp/
  next_deadline: 2027-01-15
  page_limit: 15
  review_type: single-blind
  core_rank: B
  topics: [web engineering, web applications]
  checked_on: 2026-12-10
"""


def write_catalogue(tmp_path: Path, text: str) -> Path:
    """Save a conferences file for one test and return its path."""
    path = tmp_path / "conferences.yaml"
    path.write_text(text, encoding="utf-8")
    return path


def test_valid_catalogue_loads_with_dates_and_tba(tmp_path: Path) -> None:
    second = EXAMPLE_ENTRY.replace("EXWE", "EXKG").replace("2027-01-15", "tba")

    exwe, exkg = load_conferences(write_catalogue(tmp_path, EXAMPLE_ENTRY + second))

    assert exwe.acronym == "EXWE"
    assert exwe.next_deadline == date(2027, 1, 15)
    assert str(exwe.cfp_url) == "https://example.org/exwe/cfp/"
    assert exwe.topics == ["web engineering", "web applications"]
    assert exkg.next_deadline == "tba"


def test_entry_without_cfp_url_is_rejected_with_a_clear_message(tmp_path: Path) -> None:
    second = EXAMPLE_ENTRY.replace("EXWE", "EXKG").replace(
        "  cfp_url: https://example.org/exwe/cfp/\n", ""
    )

    with pytest.raises(ValueError, match=r"entry 2 \(EXKG\): cfp_url is missing"):
        load_conferences(write_catalogue(tmp_path, EXAMPLE_ENTRY + second))


def example(acronym: str, topics: list[str]) -> Conference:
    """The invented example venue with its own acronym and topics."""
    entry = yaml.safe_load(EXAMPLE_ENTRY)[0]
    return Conference.model_validate({**entry, "acronym": acronym, "topics": topics})


def test_exact_topic_match_ranks_first() -> None:
    partial = example("PART", ["provenance and trust on the web"])
    exact = example("EXACT", ["provenance", "linked data"])
    unrelated = example("OTHER", ["software testing"])

    ranked = filter_by_topic([partial, unrelated, exact], ["provenance"])

    assert [(conference.acronym, score) for conference, score in ranked] == [
        ("EXACT", 1.0),
        ("PART", 0.5),
    ]


def test_keywords_ignore_case_and_spaces_and_scores_average_over_keywords() -> None:
    both = example("BOTH", ["Provenance", "Web Engineering"])
    one = example("ONE", ["provenance"])
    also_one = example("ALSO", ["web engineering"])

    ranked = filter_by_topic([one, also_one, both], ["  PROVENANCE ", "web   engineering"])

    assert [(conference.acronym, score) for conference, score in ranked] == [
        ("BOTH", 1.0),
        ("ALSO", 0.5),
        ("ONE", 0.5),
    ]


def test_topic_filter_needs_at_least_one_keyword() -> None:
    with pytest.raises(ValueError, match="at least one keyword"):
        filter_by_topic([example("EXWE", ["provenance"])], ["", "   "])


@pytest.mark.parametrize(
    ("text", "message"),
    [
        (
            EXAMPLE_ENTRY.replace("cfp_url:", "cfp_ulr:"),
            r"entry 1 \(EXWE\): cfp_url is missing; cfp_ulr: Extra inputs are not permitted",
        ),
        (EXAMPLE_ENTRY + EXAMPLE_ENTRY, "acronym EXWE appears twice"),
        ("name: Example Conference\nacronym: EXWE\n", "must be a list of conferences"),
        ("", "must be a list of conferences"),
    ],
    ids=["typo in a field name", "same acronym twice", "not a list", "empty file"],
)
def test_catalogue_mistakes_are_named_clearly(tmp_path: Path, text: str, message: str) -> None:
    with pytest.raises(ValueError, match=message):
        load_conferences(write_catalogue(tmp_path, text))


def test_real_catalogue_loads_without_errors() -> None:
    conferences = load_conferences(CATALOGUE)

    assert len(conferences) == 15
    assert {"ICWE", "ESWC", "ISWC", "MODELS"} <= {conference.acronym for conference in conferences}


def test_real_catalogue_has_no_stale_deadlines_and_only_https_links() -> None:
    for conference in load_conferences(CATALOGUE):
        if conference.next_deadline != "tba":
            assert conference.next_deadline >= conference.checked_on, conference.acronym
        assert conference.url.scheme == "https", conference.acronym
        assert conference.cfp_url.scheme == "https", conference.acronym
        assert conference.topics, conference.acronym
