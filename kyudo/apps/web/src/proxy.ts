/**
 * Before a page renders: a visitor without a session goes to /login first and comes back
 * afterwards. Only the cookie's presence is checked here; the API checks the session itself.
 */
import { type NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, loginHref, needsSignIn } from "@/lib/session";

export function proxy(request: NextRequest): NextResponse {
  const { pathname, search } = request.nextUrl;
  const context = {
    hasSession: request.cookies.has(SESSION_COOKIE),
    mock: process.env.NEXT_PUBLIC_DEMO_MOCKS === "1",
  };
  if (!needsSignIn(pathname, context)) return NextResponse.next();
  return NextResponse.redirect(new URL(loginHref(`${pathname}${search}`), request.url));
}

export const config = {
  // Pages only: not the API (it answers 401 itself), Next's files or the icons.
  matcher: ["/((?!api/|_next/|icon\\.svg|favicon\\.ico|robots\\.txt).*)"],
};
