/**
 * Settings for the Playwright end-to-end tests (used by playwright.config.ts, not by the app).
 * Values come from the terminal first, then from the E2E_ lines of kyudo/.env, so
 * `make e2e` and `npx playwright test` both work without typing them each time.
 */
import { parseEnv } from "node:util";

const PREFIX = "E2E_";
const LOCAL = "http://localhost:3000";

export interface E2eSettings {
  /** Address the robot browser opens. */
  baseURL: string;
  /** Login for the staging pop-up (Caddy basic auth), only when both values are set. */
  httpCredentials?: { username: string; password: string };
  /** The E2E_ values to put into process.env, so the tests can read E2E_USER and E2E_PASSWORD. */
  env: Record<string, string>;
}

/** Combine terminal values and the E2E_ lines of kyudo/.env (null: no file); empty means not set. */
export function e2eSettings(
  processEnv: Readonly<Record<string, string | undefined>>,
  envFileText: string | null,
): E2eSettings {
  const fromFile = envFileText === null ? {} : parseEnv(envFileText);
  const env: Record<string, string> = {};
  for (const source of [fromFile, processEnv]) {
    for (const [name, value] of Object.entries(source)) {
      if (name.startsWith(PREFIX) && value) env[name] = value;
    }
  }
  const username = env.E2E_HTTP_USER;
  const password = env.E2E_HTTP_PASSWORD;
  return {
    baseURL: env.E2E_BASE_URL ?? LOCAL,
    httpCredentials: username && password ? { username, password } : undefined,
    env,
  };
}
