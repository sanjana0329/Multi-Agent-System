import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { e2eSettings } from "./src/lib/e2eSettings";

// Each person keeps E2E_BASE_URL, E2E_USER, E2E_PASSWORD (and for staging E2E_HTTP_USER,
// E2E_HTTP_PASSWORD for the pop-up) in their own kyudo/.env; only the E2E_ lines are read.
const envFile = join(__dirname, "..", "..", ".env");
const settings = e2eSettings(process.env, existsSync(envFile) ? readFileSync(envFile, "utf8") : null);
Object.assign(process.env, settings.env);
const { baseURL, httpCredentials } = settings;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    httpCredentials,
    timezoneId: "Europe/Berlin",
    locale: "en-GB",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } },
    { name: "phone", use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } } },
  ],
});
