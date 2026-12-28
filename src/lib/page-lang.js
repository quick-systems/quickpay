import { LANG_COOKIE_NAME, normaliseSiteLang, pickBilingualLang, pickSiteLang } from "@/lib/site-lang";

// A page whose address names its language (/docs?lang=pl) tells the root layout through this request header, set by
// the proxy: layouts get no search params, and the first HTML should already carry the page's <html lang>.
export const PAGE_LANG_HEADER = "x-qp-page-lang";
// The dashboard's language, for the same reason. It has its own header because its words come from another dictionary
// than the public site's (getT in lib/i18n-server).
export const DASH_LANG_HEADER = "x-qp-dash-lang";
// These pages are written in English and Polish: they always get one of the two.
export const PAGE_LANG_PATHS = Object.freeze(["/docs", "/discord-shop", "/sell-digital-products", "/website-checkout", "/webhooks", "/creators"]);
// The public site speaks 19 languages: the homepage always gets one, from ?lang= or the visitor's signals.
export const SITE_LANG_PATHS = Object.freeze(["/"]);

export function askedPageLang(value) {
  const lang = typeof value === "string" ? value.trim().toLowerCase() : null;
  return lang === "en" || lang === "pl" ? lang : null;
}

const signals = (request) => ({
  cookie: request.cookies.get(LANG_COOKIE_NAME)?.value,
  country: request.headers.get("x-vercel-ip-country"),
  acceptLanguage: request.headers.get("accept-language"),
});

// The dashboard's language for one request: the saved choice, then the country and the browser.
export const dashPageLang = (request) => pickSiteLang(signals(request));

// The homepage's: ?lang= wins, then the same signals.
export function sitePageLang(request) {
  return normaliseSiteLang(request.nextUrl.searchParams.get("lang")) ?? dashPageLang(request);
}

// The language of a page in English and Polish, decided the same way between those two.
export function bilingualPageLang(request) {
  return askedPageLang(request.nextUrl.searchParams.get("lang")) ?? pickBilingualLang(signals(request));
}

/** The one address of a page in English and Polish per language: the plain path is English, ?lang=pl is Polish. */
export const bilingualPath = (path, lang) => (lang === "pl" ? `${path}?lang=pl` : path);

/**
 * Where a visitor who reads Polish goes from a plain address, or null. The plain address only ever answers in
 * English, so search engines can list it as the English page; ?lang=en keeps English for a visitor who asked for it.
 */
export function polishPageRedirect(request) {
  if (askedPageLang(request.nextUrl.searchParams.get("lang")) || bilingualPageLang(request) !== "pl") return null;
  const target = new URL(request.url);
  target.searchParams.set("lang", "pl");
  return target;
}
