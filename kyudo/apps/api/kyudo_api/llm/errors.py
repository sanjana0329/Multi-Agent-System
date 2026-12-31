"""LLM errors. Agents catch `LlmUnavailable` and mark their facts "not checked"."""


class LlmUnavailable(Exception):  # noqa: N818 - name agreed in the team plan
    """No LLM could answer; `str(error)` is a plain-language reason safe to log and show."""


class LlmTransientError(Exception):
    """A temporary failure (429, timeout, 5xx, connection) that is worth retrying."""

    def __init__(self, reason: str, retry_after: float | None = None) -> None:
        """Keep the reason and an optional server-suggested wait in seconds."""
        super().__init__(reason)
        self.retry_after = retry_after


class LlmRequestError(Exception):
    """A permanent failure (bad request, wrong key, invalid answer) that retrying cannot fix."""
