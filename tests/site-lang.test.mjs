import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import { loadModule } from "./helpers.mjs";

const root = new URL("../", import.meta.url);
const pure = { Intl, Math, JSON, URL };
const site = await loadModule("src/lib/site-lang.js", {}, pure);
const i18n = await loadModule("src/lib/i18n.js", {}, pure);

test("the public site speaks the same 19 languages as checkout, with a native name for each", () => {
  assert.deepEqual([...site.SITE_LANGS], ["en", "pl", "de", "fr", "es", "it", "pt", "nl", "sv", "nb", "da", "fi", "cs", "sk", "hu", "ro", "tr", "uk", "ja"]);
  for (const lang of site.SITE_LANGS) assert.ok(site.SITE_LANG_LABELS[lang], lang);
  assert.equal(site.LANG_COOKIE_NAME, i18n.LANG_COOKIE, "the site and the dashboard share one cookie");
});

test("the site's language comes from the saved choice, then Poland, then the browser, then the country, then English", () => {
  const pick = site.pickSiteLang;
  assert.equal(pick({ cookie: "ja", country: "PL", acceptLanguage: "pl" }), "ja", "a saved choice wins");
  assert.equal(pick({ cookie: "xx", country: "PL", acceptLanguage: "de" }), "pl", "an unknown cookie is ignored");
  assert.equal(pick({ country: "PL", acceptLanguage: "en-US,en" }), "pl", "visitors from Poland get Polish, as before");
  assert.equal(pick({ country: "DE", acceptLanguage: "en-US,en;q=0.9" }), "en", "the browser's language beats the country");
  assert.equal(pick({ acceptLanguage: "de-AT,de;q=0.9,en;q=0.8" }), "de");
  assert.equal(pick({ acceptLanguage: "zh-CN,fr;q=0.8,en;q=0.5" }), "fr", "the first language the site speaks");
  assert.equal(pick({ acceptLanguage: "no,en;q=0.5" }), "nb", "Norwegian means Bokmål");
  assert.equal(pick({ acceptLanguage: "nn-NO" }), "nb");
  assert.equal(pick({ acceptLanguage: "pt-PT" }), "pt");
  assert.equal(pick({ acceptLanguage: "fr;q=0,es;q=0.2" }), "es", "q=0 means never");
  assert.equal(pick({ country: "BR" }), "pt", "the country decides when the browser does not say");
  assert.equal(pick({ country: "jp" }), "ja");
  assert.equal(pick({ country: "CH" }), "en", "multilingual countries are left to the browser");
  assert.equal(pick({ country: "US", acceptLanguage: "zh-CN" }), "en");
  assert.equal(pick({}), "en");
  assert.equal(pick(), "en");
});

test("text in a site language reads its own messages, keeps English where one is missing, and formats like that language", () => {
  const t = i18n.createT("de", { Pricing: "Preise", "{count} sale": { one: "{count} Verkauf", other: "{count} Verkäufe" } });
  assert.equal(t.lang, "de");
  assert.equal(t("Pricing"), "Preise");
  assert.equal(t("Not translated yet"), "Not translated yet");
  assert.equal(t("nav::Docs"), "Docs", "a context prefix never shows");
  assert.equal(t.n(1, "{count} sale", "{count} sales"), "1 Verkauf");
  assert.equal(t.n(3, "{count} sale", "{count} sales"), "3 Verkäufe");
  assert.match(t.money(9.99, "EUR"), /^9,99\s€$/);
  assert.match(t.percent(2.5), /^2,5\s%$/);
  assert.equal(i18n.createT("tr", {}).percent(2.5), "%2,5", "Turkish writes the sign first");
  assert.equal(i18n.createT("ja", {}).percent(2.5), "2.5%");
  assert.equal(t.number(1234.5, { minimumFractionDigits: 2 }), "1.234,50");

  const ja = i18n.createT("ja", {});
  assert.equal(ja.lang, "ja");
  assert.equal(i18n.intlLocale("pt"), "pt-BR");
  assert.equal(i18n.intlLocale("en"), "en-GB");
  assert.equal(i18n.intlLocale("pl"), "pl-PL");
  assert.equal(i18n.createT("xx").lang, "en", "an unknown language is English");
  assert.equal(i18n.createT("en", { Pricing: "nope" })("Pricing"), "Pricing", "English never reads messages");
});

test("the proxy names the homepage's language for every request and never passes on one the client sent", async () => {
  const seen = [];
  const NextResponse = {
    next: (init) => {
      seen.push(init?.request?.headers);
      return { kind: "next" };
    },
    json: (body, init) => ({ kind: "json", status: init?.status, body }),
    redirect: (url) => ({ kind: "redirect", url: String(url) }),
  };
  const { proxy, config } = await loadModule("src/proxy.js", { "next/server": { NextResponse } }, { URL, Headers });
  const { PAGE_LANG_HEADER } = await loadModule("src/lib/page-lang.js", {}, pure);
  assert.ok(config.matcher.includes("/"));
  const visit = (query, sent = {}, cookie = null) => {
    const url = new URL(`https://quickpay.example/${query}`);
    const result = proxy({
      method: "GET",
      url: url.toString(),
      nextUrl: url,
      headers: new Headers(sent),
      cookies: { has: () => false, get: (name) => (name === "qp_lang" && cookie ? { value: cookie } : undefined) },
    });
    assert.equal(result.kind, "next", "the homepage needs no session");
    return seen.at(-1).get(PAGE_LANG_HEADER);
  };
  assert.equal(visit("?lang=ja"), "ja");
  assert.equal(visit("?lang=DE"), "de");
  assert.equal(visit("?lang=xx"), "en");
  assert.equal(visit("", {}, "fr"), "fr");
  assert.equal(visit("?lang=it", {}, "fr"), "it", "the address beats the saved choice");
  assert.equal(visit("", { "x-vercel-ip-country": "PL" }), "pl");
  assert.equal(visit("", { "accept-language": "sv-SE,sv;q=0.9" }), "sv");
  assert.equal(visit("", { [PAGE_LANG_HEADER]: "ja", "accept-language": "en" }), "en", "a client cannot set the header itself");
});

test("the root layout, the homepage and the switch all follow the site's language", async () => {
  const read = (path) => readFile(new URL(path, root), "utf8");
  const [layout, home, server, provider, sitemap] = await Promise.all([
    read("src/app/layout.js"),
    read("src/app/page.js"),
    read("src/lib/i18n-server.js"),
    read("src/components/i18n/I18nProvider.js"),
    read("src/app/sitemap.js"),
  ]);
  assert.match(layout, /const lang = htmlLang\(await getDocumentLang\(\)\);/);
  assert.match(home, /const \[lang, t\] = await Promise\.all\(\[getSiteLang\(\), getT\(\)\]\);/);
  // The footer, shared with the landing pages, holds the switch; the homepage hands it the page's language.
  const footer = await read("src/components/home/SiteFooter.js");
  assert.match(home, /<SiteFooter lang=\{lang\}/);
  assert.match(footer, /export default async function SiteFooter\(\{ lang: pageLang, langs = SITE_LANGS,/);
  assert.match(footer, /<LanguageSwitch value=\{lang\} langs=\{langs\}/);
  assert.match(home, /const Provider = lang === "pl" \? PolishProvider : lang === "en" \? I18nProvider : SiteProvider;/);
  assert.match(server, /if \(site && site !== "en" && site !== "pl"\) return createT\(site, await loadSiteMessages\(site\)\);/);
  assert.match(provider, /document\.documentElement\.lang = htmlLang\(t\.lang\);/);
  assert.match(sitemap, /SITE_LANGS\.map\(\(lang\) => \(\{ url: absoluteUrl\(`\/\?lang=\$\{lang\}`\)/);
});
