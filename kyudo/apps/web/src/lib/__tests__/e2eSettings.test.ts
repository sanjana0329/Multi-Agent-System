import { describe, expect, it } from "vitest";
import { e2eSettings } from "@/lib/e2eSettings";

const ENV_FILE = [
  "# --- End-to-end tests",
  "E2E_BASE_URL=https://staging.kyudo.example.org",
  "E2E_USER=e2e@example.org",
  'E2E_PASSWORD="pw with # and spaces"',
  "E2E_HTTP_USER=team",
  "E2E_HTTP_PASSWORD=door-pw",
  "SAIA_API_KEY=never-copied",
  "",
].join("\n");

describe("e2eSettings", () => {
  it("opens localhost without any settings, with no pop-up login", () => {
    const settings = e2eSettings({}, null);
    expect(settings.baseURL).toBe("http://localhost:3000");
    expect(settings.httpCredentials).toBeUndefined();
    expect(settings.env).toEqual({});
  });

  it("takes only the E2E_ values from kyudo/.env, never keys or other secrets", () => {
    const settings = e2eSettings({}, ENV_FILE);
    expect(settings.baseURL).toBe("https://staging.kyudo.example.org");
    expect(settings.env).toEqual({
      E2E_BASE_URL: "https://staging.kyudo.example.org",
      E2E_USER: "e2e@example.org",
      E2E_PASSWORD: "pw with # and spaces",
      E2E_HTTP_USER: "team",
      E2E_HTTP_PASSWORD: "door-pw",
    });
    expect(settings.httpCredentials).toEqual({ username: "team", password: "door-pw" });
  });

  it("lets a value typed in the terminal win over kyudo/.env", () => {
    const settings = e2eSettings({ E2E_BASE_URL: "http://localhost:8080" }, ENV_FILE);
    expect(settings.baseURL).toBe("http://localhost:8080");
    expect(settings.env.E2E_BASE_URL).toBe("http://localhost:8080");
  });

  it("treats empty lines like the ones in .env.example as not set", () => {
    const settings = e2eSettings({}, "E2E_BASE_URL=\nE2E_USER=\nE2E_HTTP_USER=team\nE2E_HTTP_PASSWORD=\n");
    expect(settings.baseURL).toBe("http://localhost:3000");
    expect(settings.env).toEqual({ E2E_HTTP_USER: "team" });
    expect(settings.httpCredentials).toBeUndefined();
  });
});
