import { NextResponse } from "next/server";

import { bilingualPageLang, DASH_LANG_HEADER, dashPageLang, PAGE_LANG_HEADER, PAGE_LANG_PATHS, polishPageRedirect, SITE_LANG_PATHS, sitePageLang } from "@/lib/page-lang";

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

// Names the page's language to the root layout and the page, and never passes on a value the client sent itself.
function nextInLang(request, header, lang) {
  const headers = new Headers(request.headers);
  headers.delete(PAGE_LANG_HEADER);
  headers.delete(DASH_LANG_HEADER);
  headers.set(header, lang);
  return NextResponse.next({ request: { headers } });
}

export function proxy(request) {
  const hasSession = SESSION_COOKIES.some((name) => request.cookies.has(name));
  const { pathname } = request.nextUrl;

  // The homepage speaks the site's 19 languages, the docs and the landing pages English and Polish. All take ?lang=.
  if (SITE_LANG_PATHS.includes(pathname)) return nextInLang(request, PAGE_LANG_HEADER, sitePageLang(request));
  if (PAGE_LANG_PATHS.includes(pathname)) {
    // Temporary and never cached: it depends on the visitor's saved language, country and browser.
    const polish = polishPageRedirect(request);
    if (polish) return NextResponse.redirect(polish, { status: 307, headers: { "Cache-Control": "private, no-store" } });
    return nextInLang(request, PAGE_LANG_HEADER, bilingualPageLang(request));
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

  if (hasSession) return nextInLang(request, DASH_LANG_HEADER, dashPageLang(request));

  const signIn = new URL("/auth", request.url);
  signIn.searchParams.set("callbackUrl", request.nextUrl.pathname);
  return NextResponse.redirect(signIn);
}

export const config = {
  matcher: ["/", "/dash/:path*", "/api/:path*", "/docs", "/discord-shop", "/sell-digital-products", "/website-checkout", "/webhooks", "/creators"],
};
