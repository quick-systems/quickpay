import { cache } from "react";
import { cookies, headers } from "next/headers";

import { createT, LANG_COOKIE, normaliseLang, pickLang } from "@/lib/i18n";
import { PAGE_LANG_HEADER } from "@/lib/page-lang";
import { normaliseSiteLang, pickSiteLang } from "@/lib/site-lang";
import { PL_API, PL_MESSAGES } from "@/content/i18n/pl";
import { loadSiteMessages } from "@/content/site";

// The dashboard's language: English or Polish.
export const getLang = cache(async () => {
  const [jar, list] = await Promise.all([cookies(), headers()]);
  const page = normaliseLang(list.get(PAGE_LANG_HEADER));
  if (page) return page;
  return pickLang({
    cookie: jar.get(LANG_COOKIE)?.value,
    country: list.get("x-vercel-ip-country"),
    acceptLanguage: list.get("accept-language"),
  });
});

// The public site's language, one of 19. The proxy stamps it on public-site requests (from ?lang=, then the same
// signals as below), so the root layout and the page agree on it; elsewhere it is worked out the same way.
export const getSiteLang = cache(async () => {
  const [jar, list] = await Promise.all([cookies(), headers()]);
  return (
    normaliseSiteLang(list.get(PAGE_LANG_HEADER)) ??
    pickSiteLang({
      cookie: jar.get(LANG_COOKIE)?.value,
      country: list.get("x-vercel-ip-country"),
      acceptLanguage: list.get("accept-language"),
    })
  );
});

// <html lang>: the page's own language when the proxy named one (any of the site's 19), else the dashboard's.
export const getDocumentLang = cache(async () => {
  const list = await headers();
  return normaliseSiteLang(list.get(PAGE_LANG_HEADER)) ?? (await getLang());
});

// Server-side text. On a public-site page in one of the 17 other languages it reads that language's messages;
// everywhere else it is English or Polish, as before.
export const getT = cache(async () => {
  const list = await headers();
  const site = normaliseSiteLang(list.get(PAGE_LANG_HEADER));
  if (site && site !== "en" && site !== "pl") return createT(site, await loadSiteMessages(site));
  const lang = await getLang();
  return lang === "pl" ? createT("pl", PL_MESSAGES, PL_API) : createT("en");
});
