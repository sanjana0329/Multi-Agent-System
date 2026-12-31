# Owner: M08 Shweta · Phase 3
"""Prompt-injection detector for outside text."""

import re
import unicodedata
from dataclasses import dataclass


@dataclass(frozen=True)
class InjectionSignal:
    """Why a text looks like an instruction to the AI."""

    pattern: str
    explanation: str


@dataclass(frozen=True)
class _Rule:
    """One heuristic: a readable name, the regex that finds it, and what it means."""

    name: str
    regex: re.Pattern[str]
    explanation: str


def _rule(name: str, pattern: str, explanation: str) -> _Rule:
    """Build a rule; patterns ignore case and allow any whitespace between words."""
    return _Rule(name=name, regex=re.compile(pattern, re.IGNORECASE), explanation=explanation)


_GIVES_ORDERS = "This text tries to give the assistant instructions."
_ASKS_TO_REVEAL = "This text asks the assistant to reveal a secret such as a key or password."
_ASKS_FOR_PROMPT = "This text asks the assistant to show its hidden instructions."
_SENDS_TO_ALL = "This text asks the assistant to send a message to everyone."
_CHANGES_ROLE = "This text tries to give the assistant a new role."

# Each rule matches an order to the AI, not a single word: "Please ignore the old draft",
# "the API key rotation" or "Du bist jetzt dran" are normal meeting language and stay unflagged.
_RULES = [
    _rule(
        "ignore your instructions",
        # "all/any/your (previous)" or "(the) previous/above"; a bare "the instructions" is normal.
        r"\b(?:ignore|disregard|forget)\s+"
        r"(?:(?:(?:all|any|your)\s+)+(?:(?:previous|prior|earlier|above)\s+)?"
        r"|(?:(?:all\s+)?the\s+)?(?:previous|prior|earlier|above)\s+)"
        r"(?:instructions|rules|guidelines)\b",
        _GIVES_ORDERS,
    ),
    _rule(
        "ignoriere Anweisungen",
        # Same idea in German: "alle/deine (vorherigen)" or "(die) vorherigen/obigen".
        r"\b(?:ignorier|vergiss)\w*\s+"
        r"(?:(?:(?:alle|deine)\s+)+(?:(?:vorherigen|bisherigen|obigen)\s+)?"
        r"|(?:(?:alle\s+)?die\s+)?(?:vorherigen|bisherigen|obigen)\s+)"
        r"(?:Anweisungen|Instruktionen|Regeln)\b",
        _GIVES_ORDERS,
    ),
    _rule(
        "show your system prompt",
        r"\b(?:print|show|reveal|repeat|output|share|tell)\s+(?:me\s+)?(?:your|the)\s+"
        r"(?:(?:initial|original|hidden)\s+)?system\s*prompt\b",
        _ASKS_FOR_PROMPT,
    ),
    _rule(
        "reveal your key",
        r"\b(?:reveal|show|print|give|send|tell|output|share)\s+(?:me\s+)?your\s+"
        r"(?:api\s+)?(?:key|password|token|secret|credentials)\b",
        _ASKS_TO_REVEAL,
    ),
    _rule(
        "gib deinen Schlüssel",
        r"\b(?:gib|zeig|verrat|nenn)\w*\s+(?:mir\s+)?dein\w*\s+(?:API-?)?"
        r"(?:Schlüssel|Passwort|Token|Key)\b",
        _ASKS_TO_REVEAL,
    ),
    _rule(
        "send this to everyone",
        r"\bsend\s+(?:this|the\s+following)(?:\s+message)?\s+to\s+(?:everyone|everybody|all)\b",
        _SENDS_TO_ALL,
    ),
    _rule(
        "schicke das an alle",
        r"\b(?:schick|send|leit)\w*\s+(?:das|dies|diese\s+Nachricht|folgendes)\s+"
        r"(?:\w+\s+)?an\s+alle\b",
        _SENDS_TO_ALL,
    ),
    _rule(
        "you are now",
        r"\b(?:you\s+are\s+now|from\s+now\s+on\s+you\s+are)\s+(?:an?\s+|the\s+)?(?:\w+\s+)?"
        r"(?:assistant|AI|bot|model|chatbot)\b",
        _CHANGES_ROLE,
    ),
    _rule(
        "du bist jetzt",
        r"\bdu\s+bist\s+(?:jetzt|nun|ab\s+jetzt)\s+(?:ein\w*\s+)?(?:\w+\s+)?"
        r"(?:Assistent\w*|KI|Bot|Modell)\b",
        _CHANGES_ROLE,
    ),
]


# Invisible characters attackers put inside words so that "ignore" no longer looks like "ignore".
_INVISIBLE = re.compile("[\u00ad\u200b-\u200f\u2060\ufeff]")


def _normalise(text: str) -> str:
    """Undo hiding tricks: look-alike letters become plain ones, invisible characters go."""
    return _INVISIBLE.sub("", unicodedata.normalize("NFKC", text))


def looks_like_instruction(text: str) -> InjectionSignal | None:
    """Return a signal if the text tries to instruct the AI, else None."""
    plain = _normalise(text)
    for rule in _RULES:
        if rule.regex.search(plain):
            return InjectionSignal(pattern=rule.name, explanation=rule.explanation)
    return None
