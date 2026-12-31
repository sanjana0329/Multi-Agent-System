// Owner: M02 Dhaval · Phase 3
/**
 * The demo path, the way the professor walks it on stage: sign in, type the goal, watch the agents,
 * open the draft and ask "Why?". Each step leaves a screenshot in the report.
 * See README.md in this folder for how to run it.
 */
import { expect as baseExpect, type Locator, type Page, test } from "@playwright/test";
import type { RunEvent } from "@/lib/contracts";
import { SESSION_COOKIE } from "@/lib/session";
import { demoRunEvents, demoRunEventsWithError } from "@/mocks/runEvents";
import { DEMO_GOAL, DEMO_RUN_ID, demoPlan, demoRuns } from "@/mocks/runs";
import { demoUser } from "@/mocks/user";

const MIN_FINISHED_AGENTS = 5;
const MIN_AGENDA_LINES = 3;
/** A real run asks a language model several times; the mock run takes about 12 seconds. */
const RUN_TIMEOUT_MS = 3 * 60_000;
/** The first page after a deploy can be slow, so checks wait longer than Playwright's 5 seconds, but clicks not forever. */
const PATIENCE_MS = 15_000;
const expect = baseExpect.configure({ timeout: PATIENCE_MS });

test.setTimeout(RUN_TIMEOUT_MS + 60_000);
test.use({ actionTimeout: PATIENCE_MS });

/** A trace records every request, and with it the password. With a real sign-in there is no trace, only screenshots. */
if (process.env.E2E_PASSWORD || process.env.E2E_HTTP_PASSWORD) test.use({ trace: "off" });

/** The agent cards on the run page that show this state word ("Done", "Stopped"). */
function agentCards(page: Page, stateWord: string): Locator {
  return page
    .getByRole("region", { name: "Agents" })
    .getByRole("article")
    .filter({ has: page.getByText(stateWord, { exact: true }) });
}

/** Waits until the run is ready for review; fails at once, with the reason, when an agent or the whole run stops. */
async function waitForFinishedAgents(page: Page): Promise<void> {
  const stopped = agentCards(page, "Stopped");
  // A run that breaks off changes no agent card; only the list of what happened says so.
  const brokenOff = page.getByRole("list", { name: "What happened" }).getByText(/^Kyudo stopped this run/);
  const reviewLink = page.getByRole("link", { name: "Review the draft" });
  await expect(
    stopped.or(brokenOff).or(reviewLink).first(),
    "The run should finish and offer the draft for review",
  ).toBeVisible({ timeout: RUN_TIMEOUT_MS });

  const reasons = await brokenOff.allInnerTexts();
  for (const card of await stopped.all()) {
    const name = await card.getByRole("heading").innerText();
    const reason = (await card.getByRole("paragraph").allInnerTexts()).join(" ");
    reasons.push(`${name} stopped: ${reason || "no reason given"}`);
  }
  if (reasons.length > 0) throw new Error(reasons.join("\n"));

  const finished = await agentCards(page, "Done").count();
  expect(finished, "Finished agents on the run page").toBeGreaterThanOrEqual(MIN_FINISHED_AGENTS);
}

/**
 * Runs one named step and adds a screenshot of its result to the report: the full page, with
 * animations finished. The text cursor stays as it is, because hiding it changes the page under React.
 */
async function demoStep(page: Page, title: string, walk: () => Promise<void>): Promise<void> {
  await test.step(title, async () => {
    await walk();
    const body = await page.screenshot({ fullPage: true, animations: "disabled", caret: "initial" });
    await test.info().attach(title, { body, contentType: "image/png" });
  });
}

/** Types into a field without the text showing up in the report: `fill` would write it there as a step title. */
async function typeSecretly(field: Locator, secret: string): Promise<void> {
  await field.focus();
  await field.evaluate((_, text) => document.execCommand("insertText", false, text), secret);
}

/** Signs in with the demo user from E2E_USER and E2E_PASSWORD. Without them (mock mode) there is no sign-in. */
async function signIn(page: Page): Promise<void> {
  const { E2E_USER: email, E2E_PASSWORD: password } = process.env;
  if (!email || !password) return;
  await page.goto("/login");
  const emailBox = page.getByRole("textbox", { name: "E-mail" });
  await expect(emailBox, "The sign-in page should be ready to type").toBeFocused();
  await emailBox.fill(email);
  const passwordBox = page.getByLabel("Password", { exact: true });
  try {
    await typeSecretly(passwordBox, password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/goal$/);
  } catch {
    // The report of a failed test holds a text copy of the page, with the password in it. So empty the field first,
    // and throw a new error, because the old one already carries such a copy.
    await passwordBox.evaluateAll((boxes) => boxes.forEach((box) => ((box as HTMLInputElement).value = "")));
    throw new Error("The demo user should be signed in");
  }
}

/** The numbered lines of the agenda on the draft sheet. */
function agendaLines(page: Page): Locator {
  return page.getByRole("list", { name: "Agenda" }).getByRole("listitem");
}

/** "Why is this here?" beside the chosen agenda line. */
function whyCard(page: Page): Locator {
  return page.getByRole("region", { name: "Why is this here?" });
}

test("demo path: goal → run → inbox → why", async ({ page }) => {
  await demoStep(page, "1 Sign in and open the goal screen", async () => {
    await signIn(page);
    await page.goto("/goal");
    await expect(page.getByRole("textbox", { name: "Your goal" }), "The goal screen should open").toBeVisible();
    // Until the runs are loaded the page is not awake yet and would miss what we type.
    await expect(page.getByText("Loading runs"), "The goal screen should finish loading").toBeHidden();
  });

  await demoStep(page, "2 Start the run with the meeting goal", async () => {
    await page.getByRole("textbox", { name: "Your goal" }).fill(DEMO_GOAL);
    await page.getByRole("button", { name: "Start the run" }).click();
    const runTitle = page.getByRole("heading", { level: 1, name: DEMO_GOAL });
    await expect(runTitle, "The run should start and open its page").toBeVisible();
  });

  await demoStep(page, "3 The agents finish", () => waitForFinishedAgents(page));

  await demoStep(page, "4 The draft shows the agenda; its first line says why it is there", async () => {
    await page.getByRole("link", { name: "Review the draft" }).click();
    await expect(page).toHaveURL(/\/inbox\/.+/);
    await expect(
      agendaLines(page).nth(MIN_AGENDA_LINES - 1),
      `The agenda should have at least ${MIN_AGENDA_LINES} lines`,
    ).toBeVisible();
    // A phone shows no Why card until a line is tapped; on a wide screen the first line is already chosen.
    await agendaLines(page).first().getByRole("button").first().click();
    await expect(whyCard(page), "The first line should say why it is there").toContainText("source found");
  });

  await demoStep(page, "5 Why? shows the source", async () => {
    await whyCard(page).getByRole("button").first().click();
    const sourceLink = page
      .getByRole("dialog")
      .getByRole("link", { name: /^Open original/ })
      .first();
    await expect(sourceLink, "Why? should link to the original source").toBeVisible();
    await expect(sourceLink).toHaveAttribute("href", /^https:\/\/.+/);
  });
});

/**
 * Opens the run page and answers its API calls in the browser with these events, so a failure can be shown
 * without a server. The session cookie only opens the page: it is made up and no server ever checks it.
 */
async function openRunWith(page: Page, baseURL: string | undefined, events: RunEvent[]): Promise<void> {
  let apiWasAsked = false;
  await page.context().addCookies([{ name: SESSION_COOKIE, value: "made-up", url: baseURL }]);
  // First the rule for every other call: a real server would refuse the made-up cookie and the page would go to sign-in.
  await page.route("**/api/**", (route) => route.fulfill({ status: 404, json: { detail: "Not part of this test" } }));
  await page.route("**/api/auth/me", (route) => route.fulfill({ json: demoUser }));
  await page.route(`**/api/runs/${DEMO_RUN_ID}`, (route) => {
    apiWasAsked = true;
    return route.fulfill({ json: { run: { ...demoRuns[0], status: "running" }, plan: demoPlan } });
  });
  const stream = events.map((event) => `event: run_event\ndata: ${JSON.stringify(event)}\n\n`).join("");
  await page.route(`**/api/runs/${DEMO_RUN_ID}/events`, (route) =>
    route.fulfill({ contentType: "text/event-stream", body: `${stream}event: end\ndata: {}\n\n` }),
  );

  await page.goto(`/run/${DEMO_RUN_ID}`);
  await expect(page.getByRole("heading", { level: 1, name: DEMO_GOAL })).toBeVisible();
  test.skip(!apiWasAsked, "The app runs on mock data, where no agent can stop. Start it without mock mode.");
}

test("a stopped agent fails the demo path with its name and reason", async ({ page, baseURL }) => {
  await openRunWith(page, baseURL, demoRunEventsWithError);
  await expect(waitForFinishedAgents(page)).rejects.toThrow(
    "Research stopped: Research could not reach arXiv – the other agents continue",
  );
});

test("a run that breaks off fails the demo path at once with the reason", async ({ page, baseURL }) => {
  const reason = "Kyudo stopped this run because something went wrong. Please start it again.";
  const brokenOff: RunEvent = { ...demoRunEvents[0], status: "error", message: reason };
  await openRunWith(page, baseURL, [...demoRunEvents.slice(0, 5), brokenOff]);
  await expect(waitForFinishedAgents(page)).rejects.toThrow(reason);
});
