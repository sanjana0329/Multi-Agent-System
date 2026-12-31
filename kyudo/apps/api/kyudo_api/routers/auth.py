"""Sign-in over HTTP: log in, log out, who am I. `SignedIn` protects every other API route.

The session lives in an HTTP-only cookie (scripts cannot read it) with SameSite=Lax, so other
sites cannot send it along with a POST; it is Secure on staging and production (HTTPS).
"""

from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, Field

from kyudo_api.config import Settings, get_settings
from kyudo_api.contracts import CurrentUser
from kyudo_api.services import auth
from kyudo_api.services.auth import (
    SESSION_COOKIE,
    AttemptCounter,
    SessionStore,
    SignedInUser,
    UserDirectory,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])


class LoginIn(BaseModel):
    """What the sign-in form sends."""

    email: str = Field(max_length=320)
    password: str = Field(min_length=1, max_length=200)


def get_user_directory(request: Request) -> UserDirectory:
    """The accounts opened at start-up."""
    users: UserDirectory = request.app.state.user_directory
    return users


def get_session_store(request: Request) -> SessionStore:
    """The session store opened at start-up."""
    sessions: SessionStore = request.app.state.session_store
    return sessions


def get_attempt_counter(request: Request) -> AttemptCounter:
    """The failed sign-in counter opened at start-up."""
    attempts: AttemptCounter = request.app.state.attempt_counter
    return attempts


Users = Annotated[UserDirectory, Depends(get_user_directory)]
Sessions = Annotated[SessionStore, Depends(get_session_store)]
Config = Annotated[Settings, Depends(get_settings)]


async def current_user(request: Request, users: Users, sessions: Sessions) -> SignedInUser:
    """The person behind the session cookie; 401 "Please sign in" without one."""
    return await auth.signed_in_user(users, sessions, request.cookies.get(SESSION_COOKIE))


SignedIn = Annotated[SignedInUser, Depends(current_user)]


def _secure(settings: Settings) -> bool:
    """Browsers send Secure cookies only over HTTPS, which local development does not use."""
    return settings.app_env in ("staging", "production")


@router.post("/login")
async def login(
    body: LoginIn,
    request: Request,
    response: Response,
    users: Users,
    sessions: Sessions,
    attempts: Annotated[AttemptCounter, Depends(get_attempt_counter)],
    settings: Config,
) -> CurrentUser:
    """Check e-mail and password and set the session cookie."""
    seconds = settings.session_hours * 3600
    token, user = await auth.log_in(
        users,
        sessions,
        attempts,
        email=body.email,
        password=body.password,
        address=request.client.host if request.client else "unknown",
        seconds=seconds,
    )
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=seconds,
        path="/",
        httponly=True,
        samesite="lax",
        secure=_secure(settings),
    )
    return user.public()


@router.post("/logout", status_code=204)
async def logout(
    request: Request, response: Response, sessions: Sessions, settings: Config
) -> None:
    """End the session and remove the cookie."""
    await auth.log_out(sessions, request.cookies.get(SESSION_COOKIE))
    response.delete_cookie(
        SESSION_COOKIE, path="/", httponly=True, samesite="lax", secure=_secure(settings)
    )


@router.get("/me")
async def me(user: SignedIn) -> CurrentUser:
    """Who is signed in (401 if nobody)."""
    return user.public()
