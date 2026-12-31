import { describe, expect, it } from "vitest";
import { loginHref, needsSignIn, safeNext } from "@/lib/session";

describe("which pages need a sign-in", () => {
  it("sends a visitor without a session to the sign-in page", () => {
    for (const path of ["/goal", "/runs", "/run/run-demo-001", "/inbox/run-demo-001"]) {
      expect(needsSignIn(path, { hasSession: false, mock: false })).toBe(true);
    }
  });

  it("keeps the sign-in page, the audience QR page and the privacy page open", () => {
    for (const path of ["/login", "/qr", "/about"]) {
      expect(needsSignIn(path, { hasSession: false, mock: false })).toBe(false);
    }
  });

  it("lets a visitor with a session through (the API still checks the session itself)", () => {
    expect(needsSignIn("/goal", { hasSession: true, mock: false })).toBe(false);
  });

  it("needs no sign-in in the mock demo", () => {
    expect(needsSignIn("/goal", { hasSession: false, mock: true })).toBe(false);
  });

  it("does not mistake a page that only starts like a public one", () => {
    expect(needsSignIn("/qrcodes", { hasSession: false, mock: false })).toBe(true);
    expect(needsSignIn("/about-us", { hasSession: false, mock: false })).toBe(true);
  });
});

describe("where to go after signing in", () => {
  it("goes back to the page the person wanted", () => {
    expect(safeNext("/run/run-demo-001?tab=why")).toBe("/run/run-demo-001?tab=why");
  });

  it("never leaves Kyudo, whatever the link says", () => {
    const tricks = [
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "javascript:alert(1)",
      "",
      null,
      "/login",
    ];
    for (const next of tricks) {
      expect(safeNext(next)).toBe("/goal");
    }
  });

  it("builds the sign-in link with the page to return to", () => {
    expect(loginHref("/run/run-demo-001")).toBe("/login?next=%2Frun%2Frun-demo-001");
    expect(loginHref("/goal")).toBe("/login");
  });
});
