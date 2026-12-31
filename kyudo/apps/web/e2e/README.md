# End-to-end test of the demo path

One command that walks through Kyudo in a real browser, the way we show it on stage:

1. Sign in and open the goal screen
2. Start the run with the goal "Review all open tasks and deadlines before the winter break"
3. Wait until the draft is ready and at least 5 agents are done
4. Open the inbox and find at least 3 agenda items with a "Verified" badge
5. Ask "Why?" on one item and check the link to its source

Every step adds a screenshot to the report. The test runs twice: on a laptop screen (1280 px) and on a phone (390 px).

Two more tests check the first one. The demo path must fail at once and say why when

- one agent stops, for example `Research stopped: Research could not reach arXiv – the other agents continue`
- the whole run breaks off: `Kyudo stopped this run because something went wrong. Please start it again.`

## Run it on your computer

Once, in `kyudo/apps/web`:

```
npm ci
npx playwright install chromium
```

Start the app with mock data and leave it running. No backend or keys are needed.

```
# macOS, Linux, Git Bash
NEXT_PUBLIC_DEMO_MOCKS=1 npm run dev

# Windows PowerShell
$env:NEXT_PUBLIC_DEMO_MOCKS = "1"; npm run dev
```

In a second terminal:

```
npx playwright test e2e/demo-path.spec.ts
npx playwright show-report
```

If `kyudo/.env` has staging values in its `E2E_` lines, empty them first. Otherwise the test opens staging.

On mock data there are no accounts, so nobody signs in, and no agent can stop, so the two failure tests are skipped. To
run those, stop the app, start it again without `NEXT_PUBLIC_DEMO_MOCKS` (in PowerShell first
`Remove-Item Env:NEXT_PUBLIC_DEMO_MOCKS`), then:

```
npx playwright test e2e/demo-path.spec.ts -g "stopped agent|breaks off"
```

They still need no backend: the tests answer the API calls themselves.

## Run it against staging

| Variable            | Meaning                                                                                |
| ------------------- | -------------------------------------------------------------------------------------- |
| `E2E_BASE_URL`      | `https://staging.kyudo-9bowtech.de`; without it the test opens `http://localhost:3000` |
| `E2E_USER`          | E-mail of the demo user                                                                |
| `E2E_PASSWORD`      | Password of the demo user                                                              |
| `E2E_HTTP_USER`     | User name for the pop-up that staging shows before Kyudo opens                         |
| `E2E_HTTP_PASSWORD` | Password for that pop-up                                                               |

Put them into `kyudo/.env`, which is never committed. The test reads only the lines that start with `E2E_`. A value you
set in the terminal wins over the file.

Before a demo, run the path three times in a row:

```
npx playwright test e2e/demo-path.spec.ts --workers 1 --repeat-each 3
```

`--workers 1` starts one run at a time, because the language model only takes a few requests per minute. Every pass
leaves one draft waiting in the inbox. The test never approves it, so no e-mail is sent.

Passwords stay out of the report. That is why there is no trace when you run with a password, only screenshots.

## When it fails

| Message                                                     | Meaning                                                                    |
| ----------------------------------------------------------- | -------------------------------------------------------------------------- |
| `<Agent> stopped: <reason>`                                 | That agent ended with an error                                             |
| `Kyudo stopped this run because something went wrong`       | The whole run broke off; the worker's log says why                         |
| `The sign-in page should be ready to type`                  | The app did not open, or staging's password is missing                     |
| `The demo user should be signed in`                         | Wrong e-mail or password, or no answer in 15 seconds; see the screenshot   |
| `The goal screen should open`                               | Kyudo asks to sign in: set both `E2E_` sign-in values                      |
| `The goal screen should finish loading`                     | The list of earlier runs did not load                                      |
| `The run should start and open its page`                    | Kyudo did not accept the goal; the screenshot shows why                    |
| `The run should finish and offer the draft for review`      | No result after 3 minutes: the run hangs, or the page gets no live updates |
| `Finished agents on the run page`                           | The draft is ready, but fewer than 5 agents are done                       |
| `The agenda should have at least 3 items with a "Verified"` | The draft did not open, or too few items are verified                      |
| `Why? should link to the original source`                   | The panel opened without a source link                                     |
| `ERR_CONNECTION_REFUSED`                                    | The app is not running, or `E2E_BASE_URL` is wrong                         |

The report shows the last screenshot. On mock data it also has a trace you can step through.
