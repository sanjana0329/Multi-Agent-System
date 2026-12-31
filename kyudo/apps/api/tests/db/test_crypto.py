"""Connector tokens are encrypted at rest and only the right key can read them."""

import pytest
from cryptography.fernet import Fernet

from kyudo_api.db.crypto import TokenCipher, TokenCipherError


def test_token_round_trips_and_is_not_stored_in_clear() -> None:
    cipher = TokenCipher(Fernet.generate_key().decode())
    sealed = cipher.encrypt("glpat-demo-token")
    assert b"glpat-demo-token" not in sealed
    assert cipher.decrypt(sealed) == "glpat-demo-token"


def test_wrong_key_gives_a_clear_error() -> None:
    sealed = TokenCipher(Fernet.generate_key().decode()).encrypt("glpat-demo-token")
    with pytest.raises(TokenCipherError, match="FERNET_KEY"):
        TokenCipher(Fernet.generate_key().decode()).decrypt(sealed)


def test_missing_or_bad_key_is_refused_up_front() -> None:
    with pytest.raises(TokenCipherError, match="FERNET_KEY"):
        TokenCipher("")
    with pytest.raises(TokenCipherError, match="FERNET_KEY"):
        TokenCipher("not-a-key")
