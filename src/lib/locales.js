export const LOCALES = Object.freeze([
  Object.freeze({ code: "en", label: "English", english: "English", stripe: "en", html: "en", legal: "en" }),
  Object.freeze({ code: "pl", label: "Polski", english: "Polish", stripe: "pl", html: "pl", legal: "pl" }),
  Object.freeze({ code: "de", label: "Deutsch", english: "German", stripe: "de", html: "de", legal: "en" }),
  Object.freeze({ code: "fr", label: "Français", english: "French", stripe: "fr", html: "fr", legal: "en" }),
  Object.freeze({ code: "es", label: "Español", english: "Spanish", stripe: "es", html: "es", legal: "en" }),
  Object.freeze({ code: "it", label: "Italiano", english: "Italian", stripe: "it", html: "it", legal: "en" }),
  Object.freeze({ code: "pt", label: "Português (Brasil)", english: "Portuguese (Brazil)", stripe: "pt-BR", html: "pt-BR", legal: "en" }),
  Object.freeze({ code: "nl", label: "Nederlands", english: "Dutch", stripe: "nl", html: "nl", legal: "en" }),
  Object.freeze({ code: "sv", label: "Svenska", english: "Swedish", stripe: "sv", html: "sv", legal: "en" }),
  Object.freeze({ code: "nb", label: "Norsk (bokmål)", english: "Norwegian", stripe: "nb", html: "nb", legal: "en" }),
  Object.freeze({ code: "da", label: "Dansk", english: "Danish", stripe: "da", html: "da", legal: "en" }),
  Object.freeze({ code: "fi", label: "Suomi", english: "Finnish", stripe: "fi", html: "fi", legal: "en" }),
  Object.freeze({ code: "cs", label: "Čeština", english: "Czech", stripe: "cs", html: "cs", legal: "en" }),
  Object.freeze({ code: "sk", label: "Slovenčina", english: "Slovak", stripe: "sk", html: "sk", legal: "en" }),
  Object.freeze({ code: "hu", label: "Magyar", english: "Hungarian", stripe: "hu", html: "hu", legal: "en" }),
  Object.freeze({ code: "ro", label: "Română", english: "Romanian", stripe: "ro", html: "ro", legal: "en" }),
  Object.freeze({ code: "tr", label: "Türkçe", english: "Turkish", stripe: "tr", html: "tr", legal: "en" }),
  Object.freeze({ code: "uk", label: "Українська", english: "Ukrainian", stripe: "auto", html: "uk", legal: "en" }),
  Object.freeze({ code: "ja", label: "日本語", english: "Japanese", stripe: "ja", html: "ja", legal: "en" }),
]);

export const DEFAULT_LOCALE = "en";
export const LOCALE_CODES = Object.freeze(LOCALES.map((locale) => locale.code));

const BY_CODE = new Map(LOCALES.map((locale) => [locale.code, locale]));

export function isLocale(value) {
  return typeof value === "string" && BY_CODE.has(value);
}

export function normaliseLocale(value) {
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

export function localeInfo(value) {
  return BY_CODE.get(normaliseLocale(value));
}

export function stripeLocale(value) {
  return localeInfo(value).stripe;
}

export function htmlLang(value) {
  return localeInfo(value).html;
}

export function legalLanguage(value) {
  return localeInfo(value).legal;
}

const pluralRules = new Map();

function pluralForm(locale, count) {
  if (!pluralRules.has(locale)) pluralRules.set(locale, new Intl.PluralRules(localeInfo(locale).html));
  return pluralRules.get(locale).select(count);
}

function fill(text, vars) {
  return text.replace(/\{(\w+)\}/g, (match, name) => (vars && vars[name] !== undefined && vars[name] !== null ? String(vars[name]) : match));
}

export function createTranslator(dictionary) {
  return function translate(locale, key, vars) {
    const code = normaliseLocale(locale);
    let entry = dictionary[code]?.[key];
    if (entry === undefined) entry = dictionary[DEFAULT_LOCALE]?.[key];
    if (entry === undefined) return key;
    if (typeof entry === "object" && entry !== null) {
      const count = Number(vars?.count ?? 0);
      const form = entry[pluralForm(code, count)] ?? entry.other ?? entry.one ?? "";
      return fill(form, vars);
    }
    return fill(entry, vars);
  };
}
