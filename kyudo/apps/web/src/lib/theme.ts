// Owner: M01 Shiv
/**
 * Light or dark notebook. The choice lives on <html class="dark"> (tokens.css reads it) and in
 * localStorage, so it survives a reload. A tiny script in the root layout puts the class back
 * before the first paint, so a dark page never flashes white.
 */

export type Theme = "light" | "dark";

/** localStorage key for the chosen theme. */
export const THEME_KEY = "kyudo-theme";

/** Runs in <head> before the page paints: only a saved "dark" turns the page dark. */
export const themeScript = `try{if(localStorage.getItem("${THEME_KEY}")==="dark")document.documentElement.classList.add("dark")}catch(e){}`;

/** The theme the page shows right now. */
export function currentTheme(): Theme {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

/** Shows the page in this theme and remembers the choice (a blocked storage only forgets it). */
export function setTheme(theme: Theme): void {
  document.documentElement.classList.toggle("dark", theme === "dark");
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Private mode may refuse storage; the page still switches.
  }
}
