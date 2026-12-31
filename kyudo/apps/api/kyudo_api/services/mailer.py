"""Sending approved e-mails: a real message with its sources, through the configured SMTP server.

Without SMTP_HOST Kyudo only logs that an e-mail is ready (its id and counts, never addresses
or text). With MAIL_DEMO_INBOX every approved e-mail goes to that one inbox and says at the
top who it was meant for, because the demo group's people are fictional (@example.org).
"""

import html
import logging
from collections.abc import Awaitable, Callable
from email.headerregistry import Address
from email.message import EmailMessage
from pathlib import Path
from typing import Any

import aiosmtplib

from kyudo_api.config import Settings
from kyudo_api.contracts import Person
from kyudo_api.graph.deps import Mailer, OutgoingEmail

log = logging.getLogger("kyudo.mail")

SENDER_NAME = "Kyudo"
APPROVED = "A person approved this e-mail in Kyudo before it was sent."
TIMEOUT_SECONDS = 20
# The Kyudo logo travels inside the e-mail (an inline picture), so no mail client loads anything.
LOGO_PNG = (Path(__file__).parent / "kyudo-logo.png").read_bytes()
LOGO_CID = "kyudo-logo@kyudo"

# Brand colours from src/styles/tokens.css; e-mail clients need inline styles, not classes.
INK, MUTED, ACCENT, PAPER, CARD, LINE = (
    "#1C1C1C",
    "#6B6460",
    "#EF5E4B",
    "#FBF7F4",
    "#FFFFFF",
    "#E9E1DB",
)

SmtpSend = Callable[..., Awaitable[Any]]


class MailSetupError(Exception):
    """The mail settings cannot work; the message says which setting to fix."""


class LogMailer:
    """Mailer that writes one log line per approved e-mail and sends nothing."""

    def __init__(self) -> None:
        """Remember what would have been sent, for the run's record and tests."""
        self.ready: list[str] = []

    async def send(self, outgoing: OutgoingEmail) -> None:
        """Log the approved e-mail without personal data."""
        email = outgoing.email
        self.ready.append(email.id)
        log.info(
            "email_ready %s recipients=%d sources=%d",
            email.id,
            len(email.to),
            len(outgoing.sources),
        )


class SmtpMailer:
    """Sends approved e-mails through one SMTP server (STARTTLS, SSL or a local test server)."""

    def __init__(
        self, settings: Settings, people: list[Person], send: SmtpSend = aiosmtplib.send
    ) -> None:
        """Check the settings once; `send` is aiosmtplib.send unless a test passes a fake."""
        sender = settings.mail_from or settings.smtp_user
        if not sender:
            raise MailSetupError("Set MAIL_FROM (or SMTP_USER) to the address Kyudo sends from.")
        self._settings, self._people, self._send, self._sender = settings, people, send, sender

    async def send(self, outgoing: OutgoingEmail) -> None:
        """Build the message and hand it to the SMTP server; errors go up to the send node."""
        settings = self._settings
        message = build_message(
            outgoing,
            sender=self._sender,
            people=self._people,
            demo_inbox=settings.mail_demo_inbox or None,
        )
        await self._send(
            message,
            hostname=settings.smtp_host,
            port=settings.smtp_port,
            username=settings.smtp_user or None,
            password=settings.smtp_password.get_secret_value() or None,
            use_tls=settings.smtp_security == "ssl",
            start_tls=settings.smtp_security == "starttls",
            timeout=TIMEOUT_SECONDS,
        )
        log.info("email_sent %s sources=%d", outgoing.email.id, len(outgoing.sources))


def make_mailer(settings: Settings, people: list[Person]) -> Mailer:
    """The SMTP mailer when SMTP_HOST is set, otherwise the log-only mailer."""
    return SmtpMailer(settings, people) if settings.smtp_host else LogMailer()


def build_message(
    outgoing: OutgoingEmail,
    *,
    sender: str,
    people: list[Person],
    demo_inbox: str | None = None,
) -> EmailMessage:
    """The e-mail as people receive it: plain text and HTML with the Kyudo logo, no source list."""
    email = outgoing.email
    recipients = [_address(people, to) for to in email.to]
    message = EmailMessage()
    message["From"] = Address(SENDER_NAME, addr_spec=sender)
    message["To"] = [Address(addr_spec=demo_inbox)] if demo_inbox else recipients
    message["Subject"] = email.subject
    domain = sender.rpartition("@")[2] or "kyudo"
    message["Message-ID"] = f"<{outgoing.run_id}.{email.id}@{domain}>"
    intended = ", ".join(str(address) for address in recipients)
    demo_note = f"Demo: Kyudo would send this e-mail to {intended}." if demo_inbox else None
    message.set_content(_plain(email.body, demo_note))
    message.add_alternative(_html(email.body, demo_note), subtype="html")
    html_part = message.get_body(preferencelist=("html",))
    if html_part is not None:
        html_part.add_related(LOGO_PNG, "image", "png", cid=f"<{LOGO_CID}>", filename="kyudo.png")
    return message


def _address(people: list[Person], email_address: str) -> Address:
    """The address with the person's name as in the group, or the bare address."""
    key = email_address.strip().lower()
    for person in people:
        if person.email.lower() == key:
            return Address(person.display_name, addr_spec=person.email)
    return Address(addr_spec=email_address.strip())


def _plain(body: str, demo_note: str | None) -> str:
    """Plain-text version: demo note, the approved text, the approval line."""
    parts = [demo_note] if demo_note else []
    parts.append(body.strip())
    parts.append(f"--\n{APPROVED}")
    return "\n\n".join(parts) + "\n"


def _html(body: str, demo_note: str | None) -> str:
    """HTML version with the brand colours and the logo; every piece of text is escaped."""
    note = (
        f'<p style="margin:0 0 20px;padding:10px 14px;border-left:3px solid {ACCENT};'
        f'background:{PAPER};color:{MUTED};font-size:14px">{html.escape(demo_note)}</p>'
        if demo_note
        else ""
    )
    text = "<br>".join(html.escape(line) for line in body.strip().splitlines())
    return (
        f'<!DOCTYPE html><html><body style="margin:0;background:{PAPER};padding:32px 12px;'
        f'font-family:Figtree,Helvetica,Arial,sans-serif">'
        f'<div style="max-width:560px;margin:0 auto;background:{CARD};border:1px solid {LINE};'
        f'border-radius:6px;padding:28px">'
        f'<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 22px">'
        f'<tr><td style="vertical-align:middle;padding-right:10px">'
        f'<img src="cid:{LOGO_CID}" width="40" height="40" alt="Kyudo" style="display:block"></td>'
        f'<td style="vertical-align:middle;font-weight:700;font-size:20px;color:{ACCENT};'
        f'letter-spacing:.02em">{SENDER_NAME}</td></tr></table>{note}'
        f'<p style="margin:0;color:{INK};font-size:16px;line-height:1.6">{text}</p>'
        f'<p style="margin:28px 0 0;padding-top:16px;border-top:1px solid {LINE};'
        f'color:{MUTED};font-size:13px">{html.escape(APPROVED)}</p>'
        "</div></body></html>"
    )
