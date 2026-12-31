"""Approved e-mails leave Kyudo for real: a clean message with the Kyudo logo, through SMTP."""

import logging
from email.message import EmailMessage
from typing import Any

import pytest
from pydantic import SecretStr

from kyudo_api.config import Settings
from kyudo_api.contracts import EmailDraft
from kyudo_api.graph.deps import OutgoingEmail
from kyudo_api.services.mailer import (
    LogMailer,
    MailSetupError,
    SmtpMailer,
    build_message,
    make_mailer,
)
from tests.graph.fakes import demo_people, finding

ANNA = "anna.mueller@example.org"
CLARA = "clara.weber@example.org"
SENDER = "kyudo.demo@example.org"
INBOX = "team-inbox@example.org"

EMAIL = EmailDraft(
    id="e1",
    to=[ANNA],
    subject="Your abstract is due Wed 16 Dec",
    body="Hi Anna,\nplease send the abstract draft to Clara by Wednesday.",
    fact_ids=["minutes-action-2"],
)
MINUTES = finding("minutes-action-2", "meeting", kind="action_item").model_copy(
    update={
        "source_label": "Minutes Thu 10 Dec",
        "source_url": "https://files.example.org/vsr-demo/minutes/2026-12-10.md",
    }
)
OUTGOING = OutgoingEmail(run_id="run-ac02780dc420", email=EMAIL, sources=[MINUTES])


def plain(message: EmailMessage) -> str:
    part = message.get_body(preferencelist=("plain",))
    assert part is not None
    return str(part.get_content())


def html(message: EmailMessage) -> str:
    part = message.get_body(preferencelist=("html",))
    assert part is not None
    return str(part.get_content())


def test_the_email_names_people_as_in_the_group_and_keeps_sources_out_of_the_text() -> None:
    message = build_message(OUTGOING, sender=SENDER, people=demo_people())

    assert message["To"] == "Anna Müller <anna.mueller@example.org>"
    assert message["From"] == "Kyudo <kyudo.demo@example.org>"
    assert message["Subject"] == "Your abstract is due Wed 16 Dec"
    assert message["Message-ID"] == "<run-ac02780dc420.e1@example.org>"
    text = plain(message)
    assert text.startswith("Hi Anna,\nplease send the abstract draft to Clara by Wednesday.")
    assert "Sources" not in text
    assert "files.example.org" not in text
    assert "A person approved this e-mail in Kyudo before it was sent." in text


def test_with_a_demo_inbox_the_email_goes_there_and_says_who_it_was_for() -> None:
    message = build_message(OUTGOING, sender=SENDER, people=demo_people(), demo_inbox=INBOX)

    assert message["To"] == INBOX
    assert plain(message).startswith(
        "Demo: Kyudo would send this e-mail to Anna Müller <anna.mueller@example.org>.\n"
    )


def test_the_html_version_escapes_the_text_shows_the_logo_and_no_sources() -> None:
    tricky = EMAIL.model_copy(update={"body": 'Hi <b>Anna</b> & <script>alert("x")</script>'})
    unsafe = MINUTES.model_copy(update={"id": "x", "source_url": "javascript:alert(1)"})
    message = build_message(
        OutgoingEmail("run-1", tricky, [MINUTES, unsafe]), sender=SENDER, people=demo_people()
    )

    page = html(message)
    assert "&lt;script&gt;" in page and "<script>" not in page
    assert "Sources" not in page and "files.example.org" not in page
    assert "javascript:" not in page
    # The Kyudo logo travels inside the e-mail (no outside link), shown at the top.
    assert '<img src="cid:kyudo-logo@kyudo"' in page
    logos = [part for part in message.walk() if part.get_content_type() == "image/png"]
    assert len(logos) == 1
    assert logos[0]["Content-ID"] == "<kyudo-logo@kyudo>"
    logo = logos[0].get_content()
    assert isinstance(logo, bytes) and logo.startswith(b"\x89PNG")


def test_an_address_outside_the_group_keeps_just_the_address() -> None:
    outsider = EMAIL.model_copy(update={"to": ["guest@example.org", CLARA]})
    message = build_message(
        OutgoingEmail("run-1", outsider, []), sender=SENDER, people=demo_people()
    )

    assert message["To"] == "guest@example.org, Clara Weber <clara.weber@example.org>"
    assert "Sources" not in plain(message)


class FakeSmtp:
    def __init__(self) -> None:
        self.calls: list[tuple[EmailMessage, dict[str, Any]]] = []

    async def __call__(self, message: EmailMessage, **options: Any) -> Any:
        self.calls.append((message, options))
        return ({}, "OK")


def smtp_settings(**overrides: Any) -> Settings:
    values: dict[str, Any] = {
        "smtp_host": "smtp.example.org",
        "smtp_user": "kyudo.demo@example.org",
        "smtp_password": SecretStr("app-password"),
        **overrides,
    }
    return Settings(_env_file=None, **values)


async def test_the_smtp_mailer_sends_through_the_configured_server_with_starttls() -> None:
    smtp = FakeSmtp()
    mailer = SmtpMailer(smtp_settings(mail_demo_inbox=INBOX), demo_people(), send=smtp)

    await mailer.send(OUTGOING)

    [(message, options)] = smtp.calls
    assert message["To"] == INBOX
    assert message["From"] == "Kyudo <kyudo.demo@example.org>"
    assert options == {
        "hostname": "smtp.example.org",
        "port": 587,
        "username": "kyudo.demo@example.org",
        "password": "app-password",
        "use_tls": False,
        "start_tls": True,
        "timeout": 20,
    }


async def test_ssl_and_a_local_test_server_without_login_are_supported() -> None:
    ssl, local = FakeSmtp(), FakeSmtp()
    await SmtpMailer(smtp_settings(smtp_port=465, smtp_security="ssl"), [], send=ssl).send(OUTGOING)
    test_server = smtp_settings(
        smtp_host="mailpit",
        smtp_port=1025,
        smtp_security="none",
        smtp_user="",
        smtp_password=SecretStr(""),
        mail_from=SENDER,
    )
    await SmtpMailer(test_server, [], send=local).send(OUTGOING)

    assert (ssl.calls[0][1]["use_tls"], ssl.calls[0][1]["start_tls"]) == (True, False)
    options = local.calls[0][1]
    assert (options["use_tls"], options["start_tls"], options["username"]) == (False, False, None)


def test_without_an_smtp_server_kyudo_only_logs_and_a_server_without_sender_is_explained() -> None:
    assert isinstance(make_mailer(Settings(_env_file=None), []), LogMailer)
    assert isinstance(make_mailer(smtp_settings(), []), SmtpMailer)
    with pytest.raises(MailSetupError, match="MAIL_FROM"):
        make_mailer(smtp_settings(smtp_user=""), [])


async def test_the_log_mailer_names_the_email_but_never_its_recipients_or_text(
    caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.INFO, logger="kyudo.mail")

    await LogMailer().send(OUTGOING)

    assert caplog.messages == ["email_ready e1 recipients=1 sources=1"]
