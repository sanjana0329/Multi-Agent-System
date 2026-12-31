"""Settings from environment variables (and kyudo/.env locally). Names match .env.example."""

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

KYUDO_DIR = Path(__file__).resolve().parents[3]
ENV_FILE = KYUDO_DIR / ".env"


class Settings(BaseSettings):
    """Every setting Kyudo reads. Secrets are SecretStr and never printed."""

    model_config = SettingsConfigDict(
        env_file=ENV_FILE, env_file_encoding="utf-8", env_ignore_empty=True, extra="ignore"
    )

    # App
    app_env: Literal["local", "test", "staging", "production"] = "local"
    public_base_url: str = "http://localhost:3000"
    secret_key: SecretStr = SecretStr("")
    fernet_key: SecretStr = SecretStr("")
    log_level: str = "INFO"
    fixtures_dir: Path = KYUDO_DIR / "data" / "fixtures"
    # Git commit stamped into the image by deploy.sh (KYUDO_COMMIT build arg); "local" otherwise.
    kyudo_commit: str = "local"

    # Stores
    database_url: str = "postgresql+asyncpg://kyudo:kyudo@localhost:5432/kyudo"
    redis_url: str = "redis://localhost:6379/0"
    fuseki_url: str = "http://localhost:3030"
    fuseki_dataset: str = "kyudo"
    fuseki_admin_password: SecretStr = SecretStr("")

    # LLM
    llm_mode: Literal["auto", "saia", "vsr", "ollama", "fake"] = "auto"
    saia_base_url: str = "https://chat-ai.academiccloud.de/v1"
    saia_api_key: SecretStr = SecretStr("")
    saia_model_planner: str = ""
    saia_model_fast: str = ""
    saia_max_parallel: int = 3
    saia_structured_method: Literal["function_calling", "json_schema", "json_mode"] = (
        "function_calling"
    )
    vsr_base_url: str = ""
    vsr_api_key: SecretStr = SecretStr("")
    vsr_model: str = ""
    vsr_window: str = ""
    vsr_window_exceptions: str = ""
    vsr_max_parallel: int = 2
    ollama_base_url: str = ""
    ollama_model: str = ""

    # Connectors (read-only, one project)
    gitlab_url: str = "https://gitlab.hrz.tu-chemnitz.de"
    gitlab_project_id: str = ""
    gitlab_token: SecretStr = SecretStr("")

    # Creating approved issues: a SEPARATE token that may only create issues in ONE demo
    # project (never the read token above). Without both, Kyudo only logs "issue ready".
    gitlab_demo_project_id: str = ""
    gitlab_demo_token: SecretStr = SecretStr("")

    # Demo and accounts (real people only via .env, never in code)
    qr_enabled: bool = False
    mail_allow_list: str = ""

    # Sending approved e-mails (no SMTP_HOST: Kyudo only logs "e-mail ready")
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_security: Literal["starttls", "ssl", "none"] = "starttls"
    smtp_user: str = ""
    smtp_password: SecretStr = SecretStr("")
    mail_from: str = ""
    mail_demo_inbox: str = ""
    max_active_runs: int = 2
    session_hours: int = 12
    demo_user_email: str = "demo@example.org"
    demo_user_password: SecretStr = SecretStr("")
    admin_email: str = ""
    admin_name: str = "Admin"
    admin_password: SecretStr = SecretStr("")


@lru_cache
def get_settings() -> Settings:
    """Settings for the running process (read once)."""
    return Settings()


def allowed_recipients(settings: Settings, group_addresses: list[str]) -> frozenset[str]:
    """Addresses approved e-mails may go to: MAIL_ALLOW_LIST, else the group's own (demo)."""
    listed = [address.strip() for address in settings.mail_allow_list.split(",")]
    return frozenset(
        address.lower() for address in (listed if any(listed) else group_addresses) if address
    )
