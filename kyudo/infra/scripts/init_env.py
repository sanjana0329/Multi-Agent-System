"""Create kyudo/.env from .env.example with fresh secrets. Never overwrites an existing .env.

    python3 infra/scripts/init_env.py                                      # your laptop
    python3 infra/scripts/init_env.py --server staging --domain example.de  # on the server
"""

from __future__ import annotations

import argparse
import base64
import os
import re
import secrets
import sys
from pathlib import Path

KYUDO = Path(__file__).resolve().parents[2]

SERVER = {
    "staging": {"KYUDO_PROJECT": "kyudo-staging", "KYUDO_WEB_PORT": "3100", "KYUDO_API_PORT": "8100"},
    "production": {"KYUDO_PROJECT": "kyudo-prod", "KYUDO_WEB_PORT": "3000", "KYUDO_API_PORT": "8000"},
}


def values(server: str | None, domain: str | None) -> dict[str, str]:
    """Fresh secrets plus the settings for a laptop or for one server stack."""
    chosen = {
        "APP_ENV": "local",
        "LLM_MODE": "fake",
        "POSTGRES_PASSWORD": secrets.token_urlsafe(24),
        "FUSEKI_ADMIN_PASSWORD": secrets.token_urlsafe(24),
        "SECRET_KEY": secrets.token_urlsafe(48),
        "FERNET_KEY": base64.urlsafe_b64encode(os.urandom(32)).decode(),
        "DEMO_USER_PASSWORD": secrets.token_urlsafe(12),
    }
    if server:
        host = domain if server == "production" else f"staging.{domain}"
        chosen |= SERVER[server] | {
            "APP_ENV": server,
            "PUBLIC_BASE_URL": f"https://{host}",
            "FUSEKI_HEAP": "512m",
        }
    return chosen


def main(argv: list[str] | None = None, kyudo_dir: Path = KYUDO) -> int:
    """Write .env once."""
    parser = argparse.ArgumentParser(description="Create kyudo/.env with fresh secrets.")
    parser.add_argument("--server", choices=sorted(SERVER), help="settings for a server stack")
    parser.add_argument("--domain", help="the site's domain, e.g. example.de (with --server)")
    args = parser.parse_args(argv)
    if args.server and not args.domain:
        parser.error("--server needs --domain")

    target = kyudo_dir / ".env"
    if target.exists():
        print(f"{target} already exists - left unchanged.")
        return 0
    chosen = values(args.server, args.domain)
    lines = []
    for line in (kyudo_dir / ".env.example").read_text(encoding="utf-8").splitlines():
        match = re.match(r"^([A-Z0-9_]+)=$", line)
        if match and match.group(1) in chosen:
            line = f"{match.group(1)}={chosen[match.group(1)]}"
        lines.append(line)
    target.write_text("\n".join(lines) + "\n", encoding="utf-8")
    os.chmod(target, 0o600)
    print(f"Created {target} ({chosen['APP_ENV']}, LLM_MODE=fake, fresh secrets).")
    print("Add SAIA_API_KEY and set LLM_MODE=auto yourself when you want real LLM answers.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
