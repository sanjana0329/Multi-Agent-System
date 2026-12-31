"""Settings come from the environment; nothing secret has a real default."""

from pathlib import Path

import pytest

from kyudo_api.config import Settings, allowed_recipients


def test_defaults_work_for_local_development(monkeypatch: pytest.MonkeyPatch) -> None:
    # CI sets LLM_MODE=fake; this test is about the defaults, so the environment is cleared.
    for name in ("LLM_MODE", "SAIA_BASE_URL", "VSR_MAX_PARALLEL", "SAIA_API_KEY"):
        monkeypatch.delenv(name, raising=False)
    settings = Settings(_env_file=None)
    assert settings.llm_mode == "auto"
    assert settings.saia_base_url == "https://chat-ai.academiccloud.de/v1"
    assert settings.vsr_max_parallel == 2
    assert settings.saia_api_key.get_secret_value() == ""


def test_environment_overrides_defaults(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("LLM_MODE", "fake")
    monkeypatch.setenv("VSR_WINDOW", "18:00-20:00")
    monkeypatch.setenv("QR_ENABLED", "true")
    settings = Settings(_env_file=None)
    assert settings.llm_mode == "fake"
    assert settings.vsr_window == "18:00-20:00"
    assert settings.qr_enabled is True


def test_unknown_llm_mode_is_refused(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("LLM_MODE", "gpt")
    with pytest.raises(ValueError, match="llm_mode"):
        Settings(_env_file=None)


def test_secrets_are_hidden_when_printed(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SAIA_API_KEY", "saia-secret-123")
    assert "saia-secret-123" not in repr(Settings(_env_file=None))


def test_empty_lines_in_the_env_file_use_the_defaults(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    for name in ("SAIA_MAX_PARALLEL", "LOG_LEVEL", "LLM_MODE"):
        monkeypatch.delenv(name, raising=False)
    env = tmp_path / ".env"
    env.write_text("SAIA_MAX_PARALLEL=\nLOG_LEVEL=\nLLM_MODE=\n", encoding="utf-8")
    settings = Settings(_env_file=env)
    assert settings.saia_max_parallel == 3
    assert settings.log_level == "INFO"
    assert settings.llm_mode == "auto"


def test_env_example_has_no_comments_after_values() -> None:
    """Docker Compose reads `KEY=  # note` as the value '# note', so notes go on their own line."""
    example = Path(__file__).resolve().parents[3] / ".env.example"
    for line in example.read_text(encoding="utf-8").splitlines():
        if line and not line.startswith("#"):
            assert "#" not in line, line


def test_e_mails_go_only_to_the_allow_list_or_else_to_the_demo_group() -> None:
    group = ["jonas.becker@example.org"]
    listed = Settings(_env_file=None, mail_allow_list=" Team@Example.org, ,kyudo@example.org")

    assert allowed_recipients(listed, group) == {"team@example.org", "kyudo@example.org"}
    assert allowed_recipients(Settings(_env_file=None), group) == {"jonas.becker@example.org"}
