import { pl } from "./pl.js";
import { en } from "./en.js";

export const OWNER_MARKER = "OWNER CONFIRMATION REQUIRED";
export const LANGUAGES = ["pl", "en"];
export const DEFAULT_LANGUAGE = "pl";

const TEXT = { pl, en };

const RELEASE = { version: "2026-12-05", date: "2026-12-05", status: "FINAL" };

export const DOCUMENTS = {
  privacy: { id: "privacy", slug: "privacy", ...RELEASE },
  terms: { id: "terms", slug: "terms", ...RELEASE },
  seller_terms: { id: "seller_terms", slug: "seller-terms", ...RELEASE },
  cookies: { id: "cookies", slug: "cookies", ...RELEASE },
  dpa: { id: "dpa", slug: "dpa", ...RELEASE },
};

export const DOCUMENT_IDS = Object.keys(DOCUMENTS);

export const ACCEPTANCE_DOCUMENTS = ["terms", "seller_terms", "dpa"];

export const UI = {
  pl: {
    version: "Wersja",
    date: "Data",
    status: "Status",
    draft: "PROJEKT: dokument nie jest jeszcze obowiązujący i wymaga potwierdzenia przez właściciela oraz prawnika.",
    language: "Język",
    documents: "Dokumenty",
    contents: "Spis treści",
  },
  en: {
    version: "Version",
    date: "Date",
    status: "Status",
    draft: "DRAFT: this document is not in force yet and must be confirmed by the owner and a lawyer.",
    language: "Language",
    documents: "Documents",
    contents: "Contents",
  },
};

export function normaliseLanguage(value) {
  const lang = Array.isArray(value) ? value[0] : value;
  return LANGUAGES.includes(lang) ? lang : DEFAULT_LANGUAGE;
}

export function documentIdForSlug(slug) {
  return DOCUMENT_IDS.find((id) => DOCUMENTS[id].slug === slug) ?? null;
}

export function currentVersion(id) {
  return DOCUMENTS[id]?.version ?? null;
}

export function documentTitle(id, lang = DEFAULT_LANGUAGE) {
  return TEXT[normaliseLanguage(lang)][id]?.title ?? null;
}

export function legalDocument(id, lang = DEFAULT_LANGUAGE) {
  const meta = DOCUMENTS[id];
  if (!meta) return null;
  const language = normaliseLanguage(lang);
  return { ...meta, lang: language, ...TEXT[language][id] };
}

export function legalText(lang) {
  return TEXT[lang] ?? null;
}
