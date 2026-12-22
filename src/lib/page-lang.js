import { LANG_COOKIE_NAME, normaliseSiteLang, pickSiteLang } from "@/lib/site-lang";

// A page whose address names its language (/docs?lang=pl) tells the root layout through this request header, set by
// the proxy: layouts get no search params, and the first HTML should already carry the page's <html lang>.
export const PAGE_LANG_HEADER = "x-qp-page-lang";
export const PAGE_LANG_PATHS = Object.freeze(["/docs", "/discord-shop", "/sell-digital-products", "/website-checkout", "/webhooks", "/creators"]);
// The public site speaks 19 languages: the homepage always gets one, from ?lang= or the visitor's signals.
export const SITE_LANG_PATHS = Object.freeze(["/"]);

export function askedPageLang(value) {
  const lang = typeof value === "string" ? value.trim().toLowerCase() : null;
  return lang === "en" || lang === "pl" ? lang : null;
}

// The homepage's language for one request: ?lang= wins, then the saved choice, country and browser.
export function sitePageLang(request) {
  return (
    normaliseSiteLang(request.nextUrl.searchParams.get("lang")) ??
    pickSiteLang({
      cookie: request.cookies.get(LANG_COOKIE_NAME)?.value,
      country: request.headers.get("x-vercel-ip-country"),
      acceptLanguage: request.headers.get("accept-language"),
    })
  );
}
