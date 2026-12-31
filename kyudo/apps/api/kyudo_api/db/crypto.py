"""Encryption for connector tokens at rest (Fernet, key from FERNET_KEY)."""

from cryptography.fernet import Fernet, InvalidToken

KEY_HELP = (
    "FERNET_KEY must be a Fernet key. Create one with: uv run python -c "
    '"from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"'
)


class TokenCipherError(Exception):
    """The key is missing or wrong; the message says how to fix it."""


class TokenCipher:
    """Encrypts and decrypts connector tokens."""

    def __init__(self, key: str) -> None:
        """Use the Fernet key from FERNET_KEY."""
        try:
            self._fernet = Fernet(key.encode())
        except ValueError as exc:
            raise TokenCipherError(KEY_HELP) from exc

    def encrypt(self, token: str) -> bytes:
        """Encrypt a token for storage."""
        return self._fernet.encrypt(token.encode())

    def decrypt(self, sealed: bytes) -> str:
        """Decrypt a stored token."""
        try:
            return self._fernet.decrypt(sealed).decode()
        except InvalidToken as exc:
            raise TokenCipherError(
                "This token was encrypted with a different FERNET_KEY. "
                "Restore the old key or add the connection again."
            ) from exc
