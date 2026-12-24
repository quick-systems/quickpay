import { cache } from "react";
import { cookies, headers } from "next/headers";

import { createT, LANG_COOKIE } from "@/lib/i18n";
import { DASH_LANG_HEADER, PAGE_LANG_HEADER } from "@/lib/page-lang";
import { bilingual, normaliseSiteLang, pickBilingualLang, pickSiteLang } from "@/lib/site-lang";
import { loadDashMessages } from "@/content/i18n";
import { loadSiteMessages } from "@/content/site";

const signals = cache(async () => {
  const [jar, list] = await Promise.all([cookies(), headers()]);
  return {
    cookie: jar.get(LANG_COOKIE)?.value,
    country: list.get("x-vercel-ip-country"),
    acceptLanguage: list.get("accept-language"),
  };
});

// The language the proxy named for this request, if it passed there: a public page's or the dashboard's.
const namedLang = cache(async () => {
  const list = await headers();
  return normaliseSiteLang(list.get(PAGE_LANG_HEADER)) ?? normaliseSiteLang(list.get(DASH_LANG_HEADER));
});

// The visitor's language, one of 19, for the public site and the dashboard alike. The proxy stamps it on their
// requests, so the root layout and the page agree on it; elsewhere it is worked out from the same signals.
export const getLang = cache(async () => (await namedLang()) ?? pickSiteLang(await signals()));

// The language of a page that is written in English and Polish only (sign in, the docs, not found).
export const getBilingualLang = cache(async () => {
  const named = await namedLang();
  return named ? bilingual(named) : pickBilingualLang(await signals());
});

// <html lang>: the language the proxy named, else that of the pages it does not pass, which have English and Polish.
export const getDocumentLang = cache(async () => (await namedLang()) ?? getBilingualLang());

const textIn = async (lang) => {
  const { messages, api } = await loadDashMessages(lang);
  return createT(lang, messages, api);
};

// Server-side text. On a public-site page in one of the 17 languages beyond English and Polish it reads that
// language's site messages; everywhere else the dashboard's, which in Polish hold the site's as well.
export const getT = cache(async () => {
  const list = await headers();
  const site = normaliseSiteLang(list.get(PAGE_LANG_HEADER));
  if (site && site !== "en" && site !== "pl") return createT(site, await loadSiteMessages(site));
  return textIn(await getLang());
});

export const getBilingualT = cache(async () => textIn(await getBilingualLang()));
