import { LOCALES } from "@/lib/locales";

// The public site (homepage, navigation, footer, cookie notice) speaks the same 19 languages as checkout, product
// pages, tips and the bot. The dashboard and the docs articles speak English and Polish (LANGS in lib/i18n).
export const SITE_LANGS = Object.freeze(LOCALES.map((locale) => locale.code));
// One cookie for both: the dashboard reads English or Polish from it, the public site any of its 19.
export const LANG_COOKIE_NAME = "qp_lang";
export const SITE_LANG_LABELS = Object.freeze(Object.fromEntries(LOCALES.map((locale) => [locale.code, locale.label])));

// Countries whose visitors read one of the site's languages, for when the browser does not say. Countries with
// more than one language (Belgium, Switzerland, Canada, Luxembourg) are left to the browser.
const COUNTRY_LANG = Object.freeze({
  PL: "pl",
  DE: "de", AT: "de", LI: "de",
  FR: "fr", MC: "fr",
  ES: "es", MX: "es", AR: "es", CO: "es", CL: "es", PE: "es", VE: "es", EC: "es", GT: "es", CU: "es", BO: "es",
  DO: "es", HN: "es", PY: "es", SV: "es", NI: "es", CR: "es", PA: "es", UY: "es",
  IT: "it", SM: "it", VA: "it",
  BR: "pt", PT: "pt",
  NL: "nl",
  SE: "sv",
  NO: "nb",
  DK: "da",
  FI: "fi",
  CZ: "cs",
  SK: "sk",
  HU: "hu",
  RO: "ro", MD: "ro",
  TR: "tr",
  UA: "uk",
  JP: "ja",
});

const ALIASES = Object.freeze({ no: "nb", nn: "nb" });

export function normaliseSiteLang(value) {
  const lang = typeof value === "string" ? value.trim().toLowerCase() : null;
  return lang && SITE_LANGS.includes(lang) ? lang : null;
}

export function countryLang(country) {
  return COUNTRY_LANG[String(country ?? "").trim().toUpperCase()] ?? null;
}

// The first language in Accept-Language (by weight, then order) that the site speaks.
export function browserSiteLang(header) {
  const ranked = String(header ?? "")
    .split(",")
    .map((part, index) => {
      const [tag, ...params] = part.trim().split(";");
      const q = params.map((param) => param.trim().match(/^q=([\d.]+)$/)).find(Boolean);
      const base = tag.trim().toLowerCase().split("-")[0];
      return { lang: ALIASES[base] ?? base, q: q ? Number(q[1]) : 1, index };
    })
    .filter((entry) => SITE_LANGS.includes(entry.lang) && entry.q > 0)
    .sort((a, b) => b.q - a.q || a.index - b.index);
  return ranked[0]?.lang ?? null;
}

// A saved choice wins. Visitors from Poland get Polish, as they always have; everyone else gets their browser's
// language when the site speaks it, then their country's, then English.
export function pickSiteLang({ cookie, country, acceptLanguage } = {}) {
  const chosen = normaliseSiteLang(cookie);
  if (chosen) return chosen;
  if (countryLang(country) === "pl") return "pl";
  return browserSiteLang(acceptLanguage) ?? countryLang(country) ?? "en";
}
