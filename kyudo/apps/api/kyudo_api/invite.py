"""Invite a person to a group (Kyudo has no self sign-up).

    python -m kyudo_api.invite <email> "<name>" [--group vsr-demo] [--owner]

Locally: `make invite EMAIL=... NAME="..."`. On the server, inside the API container:
`docker compose --env-file .env -f infra/docker-compose.yml -f infra/compose.server.yml
exec api python -m kyudo_api.invite <email> "<name>"`.

It prints a new password once. The password is never logged and only its hash is stored;
hand it over in person. Inviting an existing account gives it a new password.
"""

import argparse
import asyncio
import secrets
import sys
from collections.abc import Awaitable, Callable
from functools import partial
from typing import TextIO

from pydantic import EmailStr, TypeAdapter, ValidationError

from kyudo_api.config import get_settings
from kyudo_api.db.seed import DEMO_GROUP
from kyudo_api.db.session import make_engine, make_sessionmaker
from kyudo_api.db.users import Invitation, Role, UnknownGroupError, invite_user

Invite = Callable[..., Awaitable[Invitation]]


def _arguments(argv: list[str]) -> argparse.Namespace:
    """Read the command line."""
    parser = argparse.ArgumentParser(prog="python -m kyudo_api.invite")
    parser.add_argument("email")
    parser.add_argument("name")
    parser.add_argument("--group", default=DEMO_GROUP[0], help="group slug (default: %(default)s)")
    parser.add_argument("--owner", action="store_true", help="make the person the group's owner")
    return parser.parse_args(argv)


def new_password() -> str:
    """A random 16-character password."""
    return secrets.token_urlsafe(12)


async def run(argv: list[str], *, invite: Invite, out: TextIO, err: TextIO) -> int:
    """Check the input, invite, and print the password once; returns the exit code."""
    args = _arguments(argv)
    try:
        email = TypeAdapter(EmailStr).validate_python(args.email.strip())
    except ValidationError:
        err.write(f"'{args.email}' is not an e-mail address.\n")
        return 2
    if not args.name.strip():
        err.write("Please give the person's name as it should appear in Kyudo.\n")
        return 2
    role: Role = "owner" if args.owner else "member"
    password = new_password()
    try:
        result = await invite(
            email=email, name=args.name, group_slug=args.group, role=role, password=password
        )
    except UnknownGroupError:
        err.write(f"There is no group '{args.group}'.\n")
        return 1
    done = "Invited" if result.created else "New password for"
    out.write(f"{done} {email.lower()} in {result.group_name}.\n")
    out.write(f"Password (shown once, hand it over in person): {password}\n")
    return 0


async def _main(argv: list[str]) -> int:
    """Run against the configured database."""
    engine = make_engine(get_settings().database_url)
    try:
        invite = partial(invite_user, make_sessionmaker(engine))
        return await run(argv, invite=invite, out=sys.stdout, err=sys.stderr)
    finally:
        await engine.dispose()


if __name__ == "__main__":
    raise SystemExit(asyncio.run(_main(sys.argv[1:])))
