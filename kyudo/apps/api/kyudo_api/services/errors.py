"""Refusals the user may read: a plain sentence and the HTTP status that fits it."""


class UserFacingError(Exception):
    """A request Kyudo cannot do; `message` is plain language and safe to show."""

    def __init__(self, message: str, status: int) -> None:
        """Keep the message and the HTTP status that fits it."""
        super().__init__(message)
        self.message = message
        self.status = status
