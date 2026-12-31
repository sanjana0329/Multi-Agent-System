"""The invite command: checks its input, prints a new password once, never stores it."""

import io

from kyudo_api.db.users import Invitation, UnknownGroupError
from kyudo_api.invite import run


class Recorder:
    """Stands in for the database; remembers what would have been stored."""

    def __init__(self, created: bool = True) -> None:
        self.calls: list[dict[str, str]] = []
        self._created = created

    async def __call__(self, **fields: str) -> Invitation:
        if fields["group_slug"] == "no-such-group":
            raise UnknownGroupError(fields["group_slug"])
        self.calls.append(fields)
        return Invitation(created=self._created, group_name="Demo research group")


async def invite(argv: list[str], recorder: Recorder) -> tuple[int, str, str]:
    out, err = io.StringIO(), io.StringIO()
    code = await run(argv, invite=recorder, out=out, err=err)
    return code, out.getvalue(), err.getvalue()


async def test_a_new_person_is_invited_as_member_and_sees_the_password_once() -> None:
    recorder = Recorder()

    code, out, err = await invite(["Clara.Weber@Example.org", "Clara Weber"], recorder)

    assert (code, err) == (0, "")
    [call] = recorder.calls
    assert (call["group_slug"], call["role"], call["name"]) == ("vsr-demo", "member", "Clara Weber")
    assert out.startswith("Invited clara.weber@example.org in Demo research group.\n")
    assert out.count(call["password"]) == 1 and len(call["password"]) == 16


async def test_every_invitation_gets_its_own_password() -> None:
    recorder = Recorder()

    await invite(["p1@example.org", "P1"], recorder)
    await invite(["p2@example.org", "P2", "--owner"], recorder)

    first, second = recorder.calls
    assert first["password"] != second["password"]
    assert second["role"] == "owner"


async def test_inviting_an_existing_account_says_it_got_a_new_password() -> None:
    code, out, _ = await invite(["p1@example.org", "P1"], Recorder(created=False))

    assert code == 0
    assert out.startswith("New password for p1@example.org in Demo research group.")


async def test_wrong_input_is_refused_before_anything_is_stored() -> None:
    recorder = Recorder()

    bad_email = await invite(["not-an-email", "P1"], recorder)
    no_name = await invite(["p1@example.org", "  "], recorder)
    no_group = await invite(["p1@example.org", "P1", "--group", "no-such-group"], recorder)

    assert bad_email == (2, "", "'not-an-email' is not an e-mail address.\n")
    assert no_name == (2, "", "Please give the person's name as it should appear in Kyudo.\n")
    assert no_group == (1, "", "There is no group 'no-such-group'.\n")
    assert recorder.calls == []
