# Demo security checklist – 30 minutes before the pitch

One person reads each line aloud, another checks it on the demo laptop and ticks it.
Stop and tell Shiv if any line fails; never fix settings live on stage.

## 1. Right mode, right data (T–30 min)
- [ ] The demo runs on the **production** URL (`APP_ENV=production`), not staging or localhost.
- [ ] Only the fictional demo group is loaded: Clara Weber, Jonas Becker, Anna Müller, Lena Schmidt, Khushal Senghani (P1–P5, all `@example.org`).
- [ ] Logged in as the demo user (`DEMO_USER_EMAIL`), not an admin or a personal account.
- [ ] Offline fallback ready: a second tab with the web app in mock mode (`NEXT_PUBLIC_DEMO_MOCKS=1`) that needs no API.
- [ ] `LLM_MODE` is as agreed for the pitch; if the VSR server is planned, the pitch time is inside `VSR_WINDOW`.

## 2. Nothing goes out by accident (T–25 min)
- [ ] E-mail allow-list holds only the agreed demo addresses (where it is set: ask Shiv).
- [ ] One dry run: approve one e-mail, confirm it reaches only an allow-listed inbox.
- [ ] QR intake is on (`QR_ENABLED=true`) and stops after **5** audience items; test with one item, then reset.
- [ ] The planted GitLab issue #21 ("Room note for Thursday") shows the **Suspicious** badge in "Why?".
- [ ] The planted room-booking line ends up under "Removed" with "No source for: …".

## 3. Nothing secret on screen (T–15 min)
- [ ] No `.env`, terminal with keys, password manager or GitLab token page open on the laptop.
- [ ] Browser: a clean profile, no saved-password pop-ups, bookmarks bar hidden, developer tools closed.
- [ ] Notifications off (mail, chat, calendar); "Do not disturb" on.
- [ ] Screen sharing shows one window, not the whole desktop.
- [ ] No real names, e-mails or matriculation numbers on slides, tabs or recent-files lists.

## 4. Backup (T–10 min)
- [ ] Backup video of the full demo is on the laptop **and** a USB stick, and plays without internet.
- [ ] Projector tested at 1280 px wide; text is readable from the back row.
- [ ] Laptop charger plugged in; sleep and screen saver off.

## After the pitch
- [ ] QR intake off again (`QR_ENABLED=false`); demo items closed in GitLab.
- [ ] Sign out of the demo user; close the browser profile.

Checked by: ______________ Date/time: ______________
