import { LOCALES } from "@/lib/locales";

// The public site (homepage, navigation, footer, cookie notice) and the dashboard speak the same 19 languages as
// checkout, product pages, tips and the bot.
export const SITE_LANGS = Object.freeze(LOCALES.map((locale) => locale.code));
// The docs, the landing pages, the sign in page and the legal documents are written in these two only. In any other
// language they read in English.
export const BILINGUAL_LANGS = Object.freeze(["en", "pl"]);
// One cookie for all of it: a page in two languages reads any choice but Polish as English.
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

export const bilingual = (lang) => (lang === "pl" ? "pl" : "en");

export function countryLang(country) {
  return COUNTRY_LANG[String(country ?? "").trim().toUpperCase()] ?? null;
}

// The first language in Accept-Language (by weight, then order) that the site, or the page, speaks.
export function browserSiteLang(header, langs = SITE_LANGS) {
  const ranked = String(header ?? "")
    .split(",")
    .map((part, index) => {
      const [tag, ...params] = part.trim().split(";");
      const q = params.map((param) => param.trim().match(/^q=([\d.]+)$/)).find(Boolean);
      const base = tag.trim().toLowerCase().split("-")[0];
      return { lang: ALIASES[base] ?? base, q: q ? Number(q[1]) : 1, index };
    })
    .filter((entry) => langs.includes(entry.lang) && entry.q > 0)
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

// The same for a page that only has English and Polish: another saved language means English, and a browser that
// prefers a language the page does not have is asked which of the two it would rather read.
export function pickBilingualLang({ cookie, country, acceptLanguage } = {}) {
  const chosen = normaliseSiteLang(cookie);
  if (chosen) return bilingual(chosen);
  if (countryLang(country) === "pl") return "pl";
  return browserSiteLang(acceptLanguage, BILINGUAL_LANGS) ?? "en";
}
