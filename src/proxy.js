import { NextResponse } from "next/server";

/**
 * Fast gate for the dashboard.
 *
 * Sessions are stored in the database, so the cookie is an opaque token rather
 * than a JWT and middleware cannot validate it without a database round trip.
 * This only checks that a session cookie exists, which is enough to bounce
 * signed-out visitors straight to the sign-in page instead of rendering a
 * dashboard that then fails. requireUser() still does the authoritative check
 * on the server, so a stale or revoked cookie is caught there.
 */
const SESSION_COOKIES = [
  "next-auth.session-token",
  "__Secure-next-auth.session-token",
];

export function middleware(request) {
  const hasSession = SESSION_COOKIES.some((name) => request.cookies.has(name));
  if (hasSession) return NextResponse.next();

  const signIn = new URL("/auth", request.url);
  signIn.searchParams.set("callbackUrl", request.nextUrl.pathname);
  return NextResponse.redirect(signIn);
}

export const config = {
  matcher: ["/dash/:path*"],
};
