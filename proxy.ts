import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, sessionToken } from "@/lib/auth";

/**
 * Single-user shared-password gate.
 *
 * The app has no user accounts: every Server Action is a plain POST and the DB
 * holds one hunter. Before exposing it publicly, set APP_PASSWORD in the
 * deployment environment and every page requires the cookie issued by /login.
 * With APP_PASSWORD unset (local dev), the gate is disabled.
 *
 * Next 16 renamed the `middleware` file convention to `proxy`.
 */
export default async function proxy(request: NextRequest) {
  const password = process.env.APP_PASSWORD;
  if (!password) return NextResponse.next();

  const expected = await sessionToken(password);
  if (request.cookies.get(SESSION_COOKIE)?.value === expected) return NextResponse.next();

  const url = request.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  url.searchParams.set("next", request.nextUrl.pathname);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    // Everything except the login page, assets, and the bearer-protected push endpoint.
    "/((?!login|api/push|_next/static|_next/image|favicon.ico|icon.svg|apple-touch-icon.png|manifest.webmanifest|sw.js|fonts|stamps|bg-).*)",
  ],
};
