import { afterEach, describe, expect, it } from "vitest";
import { THEME_KEY, currentTheme, setTheme, themeScript } from "@/lib/theme";

afterEach(() => {
  document.documentElement.classList.remove("dark");
  localStorage.clear();
});

describe("theme", () => {
  it("is light until someone picks dark", () => {
    expect(currentTheme()).toBe("light");
  });

  it("switches the page to dark and remembers it", () => {
    setTheme("dark");
    expect(document.documentElement).toHaveClass("dark");
    expect(currentTheme()).toBe("dark");
    expect(localStorage.getItem(THEME_KEY)).toBe("dark");
  });

  it("switches back to light", () => {
    setTheme("dark");
    setTheme("light");
    expect(document.documentElement).not.toHaveClass("dark");
    expect(localStorage.getItem(THEME_KEY)).toBe("light");
  });

  it("restores the saved choice before the page paints", () => {
    localStorage.setItem(THEME_KEY, "dark");
    new Function(themeScript)();
    expect(document.documentElement).toHaveClass("dark");
  });

  it("ignores anything but a saved 'dark'", () => {
    localStorage.setItem(THEME_KEY, "purple");
    new Function(themeScript)();
    expect(document.documentElement).not.toHaveClass("dark");
  });
});
