import { cache } from "react";
import { cookies, headers } from "next/headers";

import { createT, LANG_COOKIE, pickLang } from "@/lib/i18n";
import { PL_API, PL_MESSAGES } from "@/content/i18n/pl";

export const getLang = cache(async () => {
  const [jar, list] = await Promise.all([cookies(), headers()]);
  return pickLang({
    cookie: jar.get(LANG_COOKIE)?.value,
    country: list.get("x-vercel-ip-country"),
    acceptLanguage: list.get("accept-language"),
  });
});

export const getT = cache(async () => {
  const lang = await getLang();
  return lang === "pl" ? createT("pl", PL_MESSAGES, PL_API) : createT("en");
});
