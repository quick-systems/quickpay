import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import { loadModule } from "./helpers.mjs";
import { elements, loadJsx, render, texts } from "./legal-helpers.mjs";

const pure = { Intl, Math, JSON, URL };
const { LOCALE_CODES } = await loadModule("src/lib/locales.js", {}, pure);
const buyer = await loadModule("src/lib/buyer-locale.js", {}, pure);
const picker = await loadModule("src/lib/picker-i18n.js", {}, pure);
const plain = (value) => JSON.parse(JSON.stringify(value));

test("a product speaks its own language, else its website's, and the buyer's choice goes before both", () => {
  const website = { locale: "de" };
  assert.equal(buyer.buyerLocale({ locale: "fr", website }), "fr");
  assert.equal(buyer.buyerLocale({ locale: null, website }), "de");
  assert.equal(buyer.buyerLocale({ website }), "de", "a row read without the column still works");
  assert.equal(buyer.buyerLocale({ locale: "fr", website }, "ja"), "ja");
  assert.equal(buyer.buyerLocale({ locale: "xx", website }, "yy"), "de", "an unknown code never wins");
  assert.equal(buyer.buyerLocale({ locale: null, website: { locale: "xx" } }), "en");
  assert.equal(buyer.buyerLocale(null), "en");
});

test("?lang= is read from search params of both kinds and only names languages quickpay speaks", () => {
  for (const code of LOCALE_CODES) assert.equal(buyer.askedLocale({ lang: code }), code);
  assert.equal(buyer.askedLocale(new URLSearchParams("lang=DE")), "de");
  assert.equal(buyer.askedLocale({ lang: ["fr", "de"] }), "fr");
  for (const query of [{}, { lang: "xx" }, { lang: "" }, { lang: { a: 1 } }, new URLSearchParams("a=1"), null, undefined]) assert.equal(buyer.askedLocale(query), null);
  assert.equal(buyer.withLocale("https://quickpay.example/p/vip?ref=ada", "de"), "https://quickpay.example/p/vip?ref=ada&lang=de");
  assert.equal(buyer.withLocale("https://quickpay.example/p/vip?lang=fr", "de"), "https://quickpay.example/p/vip?lang=de");
  assert.equal(buyer.withLocale("https://quickpay.example/p/vip", null), "https://quickpay.example/p/vip");
});

test("a goal bar follows its tag, then the goal, then the page it is on", () => {
  assert.equal(buyer.goalLocale({ locale: "de" }, { shown: "fr", tag: "ja" }), "ja");
  assert.equal(buyer.goalLocale({ locale: "de" }, { shown: "fr" }), "de");
  assert.equal(buyer.goalLocale({ locale: null }, { shown: "fr" }), "fr");
  assert.equal(buyer.goalLocale({ locale: null }, { shown: "xx", tag: "yy" }), "en");
  assert.equal(buyer.goalLocale({ locale: null }), "en");
});

test("the dashboard may send no language or one of the 19, and nothing else", async () => {
  assert.deepEqual(plain(buyer.localeInput(null)), { value: null });
  for (const code of LOCALE_CODES) assert.deepEqual(plain(buyer.localeInput(code)), { value: code });
  for (const value of ["xx", "", "DE", "pt-BR", 1, true, {}, ["de"], undefined]) assert.equal(buyer.localeInput(value).error, "Unsupported language", String(value));

  const { pageSettingsInput } = await loadModule("src/lib/product-pages.js", {}, pure);
  const current = { name: "VIP", pageEnabled: false, pageSlug: "vip", description: null, imageUrl: null };
  assert.equal(pageSettingsInput({ locale: "sv" }, current).data.locale, "sv");
  assert.equal(pageSettingsInput({ locale: null }, current).data.locale, null);
  assert.equal(pageSettingsInput({ locale: "xx" }, current).error, "Unsupported language");
  assert.ok(!("locale" in (pageSettingsInput({ description: "Text" }, current).data ?? {})), "a save without the field leaves it alone");
});

const PAGE = {
  id: "btn_1",
  slug: "vip-rank",
  name: "VIP",
  price: 9.99,
  currency: "EUR",
  recurring: null,
  tip: null,
  description: null,
  imageUrl: null,
  websiteId: "web_1",
  locale: "de",
  shop: "Ada's shop",
  theme: null,
  availability: "available",
  maxQuantity: null,
  updatedAt: null,
  owner: { id: "seller_1", stripeAccountId: null },
};

const productPage = (page = PAGE) =>
  loadJsx("src/app/p/[slug]/page.js", {
    "next/navigation": { notFound: () => { throw new Error("NOT_FOUND"); } },
    "next/headers": { headers: async () => new Headers() },
    "next/server": { after: () => {} },
    "@/lib/buyer-locale": buyer,
    "@/lib/product-page-data": { loadProductPage: async () => page },
    "@/lib/checkout-theme": { DEFAULT_CHECKOUT_THEME: {}, publicCheckoutTheme: () => ({ colors: { text: "#222222", surface: "#ffffff", accent: "#0055ff", border: "#dddddd" }, appearance: {}, branding: {} }) },
    "@/lib/guilds": { chargesEnabled: async () => true },
    "@/lib/stripe": { getBaseUrl: () => "https://quickpay.example", getStripe: () => ({}), isStripeConfigured: () => false },
    "@/lib/buyer-legal": { buyerLegalLinks: (base, locale) => ({ terms: `https://quickpay.example/terms?lang=${locale === "pl" ? "pl" : "en"}`, privacy: "https://quickpay.example/privacy" }) },
    "@/lib/seo": { absoluteUrl: (path) => `https://quickpay.example${path}`, productJsonLd: () => null, productPageIndexable: () => true },
    "@/components/seo/JsonLd": { default: () => null },
    "@/components/pay/BuyerLanguage": { default: "buyer-language" },
    "@/lib/affiliate-visits": { countAffiliateVisitSafely: async () => {} },
    "@/lib/rate-limit": { clientIp: () => "", statusClientAllowed: async () => ({ ok: true }), statusSiteAllowed: async () => ({ ok: true }) },
    "@/lib/prisma": { prisma: { affiliate: { findFirst: async () => null }, discountCode: { findFirst: async () => null } } },
    "@/lib/website-subscription-portal": { manageUrlFor: async () => null },
  }, { Intl, Headers });

test("a product page opens in the seller's language, and ?lang= changes every word and price of quickpay's for that visit", async () => {
  const page = await productPage();
  const pay = await loadModule("src/lib/pay-i18n.js", {}, pure);
  const visit = async (search) => render(page.default({ params: Promise.resolve({ slug: "vip-rank" }), searchParams: Promise.resolve(search) }));

  const german = await visit({});
  assert.equal(elements(german, "main")[0].props.lang, "de");
  assert.equal(elements(german, "buyer-language")[0].props.value, "de");
  const button = elements(german, "quickpay-checkout-button")[0].props;
  assert.equal(button.lang, undefined, "without a choice the checkout keeps the seller's language");
  assert.equal(button.label, pay.payText("de", "pageBuy"));

  const japanese = await visit({ lang: "ja" });
  assert.equal(elements(japanese, "main")[0].props.lang, "ja");
  assert.equal(elements(japanese, "buyer-language")[0].props.value, "ja");
  const picked = elements(japanese, "quickpay-checkout-button")[0].props;
  assert.equal(picked.lang, "ja", "the checkout button hands the choice on");
  assert.equal(picked.label, pay.payText("ja", "pageBuy"));
  assert.equal(JSON.parse(picked["data-quickpay-preload"]).labels.buy, pay.popupLabels("ja").buy);
  assert.ok(texts(japanese).includes(pay.payText("ja", "pageSecure")));
  assert.ok(!texts(japanese).includes(pay.payText("de", "pageSecure")));

  const unknown = await visit({ lang: "xx" });
  assert.equal(elements(unknown, "main")[0].props.lang, "de");
  assert.equal(elements(unknown, "quickpay-checkout-button")[0].props.lang, undefined);
});

test("search engines get one address of a product page, while a link shared in one language previews in it", async () => {
  const page = await productPage();
  const meta = async (search) => plain(await page.generateMetadata({ params: Promise.resolve({ slug: "vip-rank" }), searchParams: Promise.resolve(search) }));
  const own = await meta({});
  assert.equal(own.alternates.canonical, "https://quickpay.example/p/vip-rank");
  assert.equal(own.alternates.languages, undefined);
  assert.equal(own.openGraph.url, "https://quickpay.example/p/vip-rank");
  assert.equal(own.openGraph.images[0].url, "https://quickpay.example/p/vip-rank/og");
  const shared = await meta({ lang: "ja" });
  assert.equal(shared.alternates.canonical, "https://quickpay.example/p/vip-rank");
  assert.equal(shared.openGraph.url, "https://quickpay.example/p/vip-rank?lang=ja");
  assert.equal(shared.openGraph.images[0].url, "https://quickpay.example/p/vip-rank/og?lang=ja");
  assert.notEqual(shared.description, own.description);
});

test("buyer pages keep the choice in the address and never touch the site's language cookie", async () => {
  const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
  const [component, og, paid, script] = await Promise.all([read("src/components/pay/BuyerLanguage.js"), read("src/app/p/[slug]/og/route.js"), read("src/app/paid/page.js"), read("public/quickpay.v1.js")]);
  assert.match(component, /url\.searchParams\.set\("lang", lang\)/);
  assert.doesNotMatch(component, /saveLang|document\.cookie|localStorage|sessionStorage/);
  assert.match(component, /onChange=\{choose\}/, "with onChange the picker never saves the site's language");
  assert.match(og, /askedLocale\(request\.nextUrl\.searchParams\) \?\? page\.locale/);
  assert.match(paid, /askedLocale\(params\) \?\? DEFAULT_LOCALE/);
  assert.match(script, /if \(current && current\.page && current\.lang\) body\.lang = current\.lang;/);
  assert.match(script, /\/progress\?\$\{goalLang\(host\)\}`/);
});

test("the language picker has its own words in all 19 languages and finds a language by any of its names", () => {
  assert.deepEqual(Object.keys(picker.PICKER_STRINGS).sort(), [...LOCALE_CODES].sort());
  const keys = Object.keys(picker.PICKER_STRINGS.en).sort();
  for (const [code, strings] of Object.entries(picker.PICKER_STRINGS)) {
    assert.deepEqual(Object.keys(strings).sort(), keys, code);
    for (const text of Object.values(strings)) {
      assert.ok(text.trim(), code);
      assert.doesNotMatch(text, /[\u2013\u2014]/, code);
    }
  }
  const find = (query) => [...picker.findLocales(query)].map((locale) => locale.code);
  assert.deepEqual(find(""), [...LOCALE_CODES]);
  assert.equal(find("german")[0], "de", "the English name");
  assert.equal(find("Deutsch")[0], "de", "its own name");
  assert.equal(find("cestina")[0], "cs", "accents do not matter");
  assert.equal(find("türkçe")[0], "tr");
  assert.equal(find("nb")[0], "nb", "the code");
  assert.equal(find("日本")[0], "ja");
  assert.deepEqual(find("klingon"), []);
});
