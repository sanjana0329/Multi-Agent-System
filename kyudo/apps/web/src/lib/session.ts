/**
 * Who has to sign in, and where they go afterwards. Used by `src/proxy.ts` before a page
 * renders and by `api.ts` when the API answers 401. The API checks every session itself;
 * this only spares people a page that cannot load.
 */

/** Name of the HTTP-only session cookie the API sets (scripts cannot read its value). */
export const SESSION_COOKIE = "kyudo_session";

const HOME = "/goal";
const LOGIN = "/login";

/** Pages anyone may open: sign-in, the audience QR page, data and privacy. */
const OPEN_PAGES = [LOGIN, "/qr", "/about"];

export interface SignInContext {
  /** The browser sent a session cookie (it may still have expired). */
  hasSession: boolean;
  /** The mock demo runs without a backend and without accounts. */
  mock: boolean;
}

/** True when this page should send the visitor to the sign-in page first. */
export function needsSignIn(pathname: string, { hasSession, mock }: SignInContext): boolean {
  if (mock || hasSession) return false;
  return !OPEN_PAGES.some((page) => pathname === page || pathname.startsWith(`${page}/`));
}

/** The page to open after signing in: only a path inside Kyudo, never another site. */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return HOME;
  if (next === LOGIN || next.startsWith(`${LOGIN}?`)) return HOME;
  return next;
}

/** The sign-in link that returns to `next` afterwards. */
export function loginHref(next: string): string {
  const target = safeNext(next);
  return target === HOME ? LOGIN : `${LOGIN}?next=${encodeURIComponent(target)}`;
}

/** Leave the current page for sign-in, coming back to it afterwards. */
export function redirectToSignIn(): void {
  const { pathname, search } = window.location;
  if (pathname === LOGIN) return;
  window.location.assign(loginHref(`${pathname}${search}`));
}
