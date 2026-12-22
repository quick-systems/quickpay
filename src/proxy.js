import { NextResponse } from "next/server";

import { askedPageLang, PAGE_LANG_HEADER, PAGE_LANG_PATHS, SITE_LANG_PATHS, sitePageLang } from "@/lib/page-lang";

const SESSION_COOKIES = [
  "next-auth.session-token",
  "__Secure-next-auth.session-token",
];

const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

// /api/csp-report only logs a summary and never reads the session; browsers send it without a usable Origin.
const CROSS_SITE_ROUTES = ["/api/auth/", "/api/bot/", "/api/webhooks/", "/api/checkout-session", "/api/checkout-button", "/api/csp-report"];

function sameSite(request) {
  const origin = request.headers.get("origin");
  if (!origin) return request.headers.get("sec-fetch-site") !== "cross-site";
  let host;
  try {
    host = new URL(origin).host;
  } catch {
    return false;
  }
  const allowed = [request.headers.get("x-forwarded-host"), request.headers.get("host"), request.nextUrl.host];
  return allowed.some((value) => value && value.split(",")[0].trim() === host);
}

export function proxy(request) {
  const hasSession = SESSION_COOKIES.some((name) => request.cookies.has(name));
  const { pathname } = request.nextUrl;

  // The homepage speaks the site's 19 languages: name the one for this request to the root layout and the page
  // (and never pass on a value the client sent itself).
  if (SITE_LANG_PATHS.includes(pathname)) {
    const headers = new Headers(request.headers);
    headers.set(PAGE_LANG_HEADER, sitePageLang(request));
    return NextResponse.next({ request: { headers } });
  }

  // The docs take ?lang=: pass it on to the root layout (and never a value the client sent itself).
  if (PAGE_LANG_PATHS.includes(pathname)) {
    const headers = new Headers(request.headers);
    headers.delete(PAGE_LANG_HEADER);
    const asked = askedPageLang(request.nextUrl.searchParams.get("lang"));
    if (asked) headers.set(PAGE_LANG_HEADER, asked);
    return NextResponse.next({ request: { headers } });
  }

  if (pathname.startsWith("/api/")) {
    // A directory ("/api/bot/") covers what is under it; a single route is matched exactly, so a future
    // /api/checkout-session-something is never exempted by accident.
    const exempt = CROSS_SITE_ROUTES.some((route) => (route.endsWith("/") ? pathname.startsWith(route) : pathname === route));
    if (hasSession && !exempt && UNSAFE_METHODS.has(request.method) && !sameSite(request)) {
      return NextResponse.json({ error: true, message: "Cross-site request blocked" }, { status: 403 });
    }
    return NextResponse.next();
  }

  if (hasSession) return NextResponse.next();

  const signIn = new URL("/auth", request.url);
  signIn.searchParams.set("callbackUrl", request.nextUrl.pathname);
  return NextResponse.redirect(signIn);
}

export const config = {
  matcher: ["/", "/dash/:path*", "/api/:path*", "/docs", "/discord-shop", "/sell-digital-products", "/website-checkout", "/webhooks", "/creators"],
};
