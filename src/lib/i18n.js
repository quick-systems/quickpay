import { createElement, Fragment } from "react";

import { formatMoney, ZERO_DECIMAL } from "@/lib/currencies";
import { htmlLang } from "@/lib/locales";
import { LANG_COOKIE_NAME, normaliseSiteLang, SITE_LANGS } from "@/lib/site-lang";

export const LANGS = Object.freeze(["en", "pl"]);
export const LANG_COOKIE = LANG_COOKIE_NAME;
export const LANG_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;
export const LANG_LABELS = Object.freeze({ en: "English", pl: "Polski" });

export const msg = (text) => text;

export function normaliseLang(value) {
  return LANGS.includes(value) ? value : null;
}

export function prefersPolish(header) {
  const ranked = String(header ?? "")
    .split(",")
    .map((part, index) => {
      const [tag, ...params] = part.trim().split(";");
      const q = params.map((param) => param.trim().match(/^q=([\d.]+)$/)).find(Boolean);
      return { base: tag.trim().toLowerCase().split("-")[0], q: q ? Number(q[1]) : 1, index };
    })
    .filter((entry) => LANGS.includes(entry.base) && entry.q > 0)
    .sort((a, b) => b.q - a.q || a.index - b.index);
  return ranked[0]?.base === "pl";
}

export function pickLang({ cookie, country, acceptLanguage } = {}) {
  const chosen = normaliseLang(cookie);
  if (chosen) return chosen;
  // Another of the public site's languages was picked: the nearest the dashboard has is English.
  if (typeof cookie === "string" && SITE_LANGS.includes(cookie)) return "en";
  if (String(country ?? "").trim().toUpperCase() === "PL") return "pl";
  return prefersPolish(acceptLanguage) ? "pl" : "en";
}

export function intlLocale(lang, english = "en-GB") {
  if (lang === "pl") return "pl-PL";
  return normaliseSiteLang(lang) && lang !== "en" ? htmlLang(lang) : english;
}

const PLACEHOLDER = /\{(\w+)\}/g;
const CONTEXT = /^[a-z][\w-]*::/;

const shown = (text) => String(text).replace(CONTEXT, "");

function fill(text, vars) {
  if (!vars) return text;
  const rich = Object.values(vars).some((value) => value !== null && typeof value === "object");
  if (!rich) return text.replace(PLACEHOLDER, (match, name) => (vars[name] ?? match).toString());
  const parts = [];
  let last = 0;
  for (const match of text.matchAll(PLACEHOLDER)) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    const value = vars[match[1]];
    parts.push(value === undefined || value === null ? match[0] : value);
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return createElement(Fragment, null, ...parts);
}

const pluralRules = new Map();
function pluralForm(lang, count) {
  if (!pluralRules.has(lang)) pluralRules.set(lang, new Intl.PluralRules(intlLocale(lang, "en-GB")));
  return pluralRules.get(lang).select(Number(count));
}

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function compilePatterns(api) {
  return Object.entries(api ?? {})
    .filter(([key]) => key.includes("{"))
    .map(([key, value]) => {
      const names = [...key.matchAll(PLACEHOLDER)].map((match) => match[1]);
      const source = key.split(PLACEHOLDER).map((part, index) => (index % 2 ? "(.+?)" : escapeRegExp(part))).join("");
      return { regex: new RegExp(`^${source}$`, "s"), names, value };
    })
    .sort((a, b) => b.regex.source.length - a.regex.source.length);
}

const formatters = new Map();
function cached(kind, locale, options, build) {
  const key = `${kind}|${locale}|${JSON.stringify(options ?? {})}`;
  if (!formatters.has(key)) formatters.set(key, build());
  return formatters.get(key);
}

function moneyIn(lang, amount, code = "PLN") {
  if (lang === "en") return formatMoney(amount, code);
  const currency = String(code || "PLN").toUpperCase();
  const digits = ZERO_DECIMAL.has(currency) ? 0 : 2;
  const locale = intlLocale(lang);
  try {
    const format = cached("money", locale, { currency }, () =>
      new Intl.NumberFormat(locale, { style: "currency", currency, minimumFractionDigits: digits, maximumFractionDigits: digits })
    );
    return format.format(Number(amount) || 0);
  } catch {
    return formatMoney(amount, code);
  }
}

const warned = new Set();
function warnMissing(lang, key) {
  if (typeof process === "undefined" || process.env?.NODE_ENV === "production" || warned.has(`${lang}|${key}`)) return;
  warned.add(`${lang}|${key}`);
  console.warn(`missing ${lang === "pl" ? "Polish" : lang} text: ${JSON.stringify(key)}`);
}

// English needs no messages. Any other language reads its own, and falls back to the English text where one is missing.
export function createT(lang = "en", messages = null, api = null) {
  const code = lang === "pl" || (normaliseSiteLang(lang) && lang !== "en") ? lang : "en";
  const pl = code === "en" ? null : messages ?? {};
  let patterns = null;

  function t(text, vars) {
    if (!pl) return fill(shown(text), vars);
    const entry = pl[text];
    if (typeof entry !== "string") warnMissing(code, text);
    return fill(typeof entry === "string" ? entry : shown(text), vars);
  }

  t.lang = code;


  t.n = (count, one, other, vars) => {
    const all = { count, ...vars };
    if (!pl) return fill(shown(Number(count) === 1 ? one : other), all);
    const entry = pl[one];
    if (!entry || typeof entry !== "object") {
      warnMissing(code, one);
      return fill(shown(Number(count) === 1 ? one : other), all);
    }
    const form = entry[pluralForm(code, count)] ?? entry.other ?? entry.many;
    return fill(form, all);
  };

  t.api = (message, fallback) => {
    const text = typeof message === "string" && message.trim() ? message : null;
    if (!text) return fallback ? t(fallback) : "";
    if (!pl) return text;
    const exact = pl[text] ?? api?.[text];
    if (typeof exact === "string") return exact;
    patterns ??= compilePatterns(api);
    for (const pattern of patterns) {
      const match = text.match(pattern.regex);
      if (!match) continue;
      const vars = Object.fromEntries(pattern.names.map((name, index) => {
        const value = match[index + 1];
        const known = pl[value] ?? api?.[value];
        return [name, typeof known === "string" ? known : value];
      }));
      return fill(pattern.value, vars);
    }
    warnMissing(code, text);
    return text;
  };

  t.money = (amount, currency) => moneyIn(t.lang, amount, currency);

  t.number = (value, options, english = "en-GB") => {
    const locale = intlLocale(t.lang, english);
    return cached("number", locale, options, () => new Intl.NumberFormat(locale, options)).format(Number(value) || 0);
  };

  t.percent = (value) => {
    const number = Number(value);
    if (!Number.isFinite(number)) return "";
    const rounded = Number(number.toFixed(2));
    if (t.lang === "en") return `${rounded}%`;
    if (t.lang === "pl") return `${String(rounded).replace(".", ",")}%`;
    // Each language writes percentages its own way: "2,5 %" in German and French, "%2,5" in Turkish.
    const locale = intlLocale(t.lang);
    const options = { style: "percent", maximumFractionDigits: 4 };
    return cached("number", locale, options, () => new Intl.NumberFormat(locale, options)).format(rounded / 100);
  };

  t.date = (value, options, english = "en-GB") => {
    const locale = intlLocale(t.lang, english);
    return cached("date", locale, options, () => new Intl.DateTimeFormat(locale, options)).format(new Date(value));
  };

  t.relative = (date, now = Date.now()) => {
    const seconds = Math.round((new Date(date).getTime() - now) / 1000);
    const abs = Math.abs(seconds);
    if (abs < 60) return t("just now");
    const locale = t.lang === "en" ? "en" : intlLocale(t.lang);
    const format = cached("relative", locale, null, () => new Intl.RelativeTimeFormat(locale, { numeric: "auto" }));
    if (abs < 3600) return format.format(Math.round(seconds / 60), "minute");
    if (abs < 86400) return format.format(Math.round(seconds / 3600), "hour");
    if (abs < 86400 * 30) return format.format(Math.round(seconds / 86400), "day");
    return t.date(date, { dateStyle: "medium", timeZone: "UTC" });
  };

  return t;
}

export const englishT = createT("en");
