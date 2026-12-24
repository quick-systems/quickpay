import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import { loadModule, workspaceFromSession } from "./helpers.mjs";
import { loadJsx, render, texts } from "./legal-helpers.mjs";

const pure = { Intl, Math, JSON, URL };
const locales = await loadModule("src/lib/locales.js", {}, pure);
const pay = await loadModule("src/lib/pay-i18n.js", { "./locales.js": locales }, pure);
const bot = await loadModule("src/lib/bot-i18n.js", {}, pure);
const legal = await loadModule("src/lib/buyer-legal.js", {}, { process: { env: { NEXTAUTH_URL: "https://quickpay.kotelek.dev" } }, String });

const placeholders = (text) => (String(text).match(/\{\w+\}/g) ?? []).sort();

test("every language maps to Stripe, html and legal languages, and anything else falls back to English", () => {
  assert.deepEqual([...locales.LOCALE_CODES], ["en", "pl", "de", "fr", "es", "it", "pt", "nl", "sv", "nb", "da", "fi", "cs", "sk", "hu", "ro", "tr", "uk", "ja"]);
  assert.equal(locales.stripeLocale("uk"), "auto");
  assert.equal(locales.stripeLocale("nb"), "nb");
  assert.equal(locales.stripeLocale("pt"), "pt-BR");
  assert.equal(locales.stripeLocale("cs"), "cs");
  assert.equal(locales.htmlLang("pt"), "pt-BR");
  assert.equal(locales.legalLanguage("pl"), "pl");
  assert.equal(locales.legalLanguage("de"), "en");
  for (const bad of ["xx", "", null, undefined, "EN", "pl-PL", { code: "pl" }]) {
    assert.equal(locales.isLocale(bad), false);
    assert.equal(locales.normaliseLocale(bad), "en");
  }
});

test("every payment page and popup text exists in every language with the same placeholders", async () => {
  const source = await readFile(new URL("../src/lib/pay-i18n.js", import.meta.url), "utf8");
  const keys = [...source.slice(source.indexOf("en: {"), source.indexOf("pl: {")).matchAll(/^\s{4}(\w+):/gm)].map((match) => match[1]);
  assert.ok(keys.length > 30);
  for (const code of locales.LOCALE_CODES) {
    for (const key of keys) {
      const english = pay.payText("en", key);
      const text = pay.payText(code, key);
      assert.ok(text && text !== key, `${code}.${key}`);
      assert.deepEqual(placeholders(text), placeholders(english), `${code}.${key}`);
      if (code !== "en" && !["noticeTerms", "secureCheckout"].includes(key)) assert.ok(source.includes(`${key}:`), key);
    }
  }
  assert.equal(pay.payText("pl", "paidTitle"), "Płatność otrzymana");
  assert.equal(pay.popupLabels("de").buy, "{name} kaufen - {price} {currency}");
  assert.equal(pay.popupLabels("nope").close, "Close checkout");
});

test("buyer legal links follow the language where a translated document exists", () => {
  assert.deepEqual(JSON.parse(JSON.stringify(legal.buyerLegalLinks(undefined, "pl"))), { terms: "https://quickpay.kotelek.dev/terms?lang=pl", privacy: "https://quickpay.kotelek.dev/privacy?lang=pl" });
  assert.equal(legal.buyerLegalLinks(undefined, "fr").terms, "https://quickpay.kotelek.dev/terms?lang=en");
  assert.equal(legal.buyerLegalLinks(undefined).terms, "https://quickpay.kotelek.dev/terms?lang=en");
});

test("server settings accept only known languages and currencies, for managers only", async () => {
  const updates = [];
  const route = await loadModule("src/app/api/guilds/[id]/route.js", {
    "@/lib/session": { getSession: async () => ({ user: { id: "u1" } }) },
    "@/lib/workspace": workspaceFromSession({ getSession: async () => ({ user: { id: "u1" } }) }),
    "@/lib/prisma": { prisma: { guild: { update: async ({ data }) => (updates.push(data), { id: "123456789012345678", ...data }) } } },
    "@/lib/api": { ok: (data) => Response.json({ error: false, ...data }), fail: (message, status = 400) => Response.json({ error: true, message }, { status }) },
    "@/lib/guilds": { assertGuildManager: async (id, userId) => userId === "u1" },
  });
  const patch = (body) => route.PATCH(new Request("https://quickpay.kotelek.dev/api/guilds/123456789012345678", { method: "PATCH", body: JSON.stringify(body) }), { params: Promise.resolve({ id: "123456789012345678" }) });
  assert.equal((await patch({ locale: "xx" })).status, 400);
  assert.equal((await patch({ locale: "pl", currency: "ABC" })).status, 400);
  assert.equal(updates.length, 0);
  const res = await patch({ locale: "pl", currency: "czk" });
  assert.equal(res.status, 200);
  assert.deepEqual(JSON.parse(JSON.stringify(updates)), [{ locale: "pl", currency: "CZK" }]);
});

test("the website buy button reports labels in the website language", async () => {
  const route = await loadModule("src/app/api/checkout-button/route.js", {
    "@/lib/affiliate-visits": { countAffiliateVisitSafely: async () => false },
    "@/lib/guilds": { chargesEnabled: async () => true },
    "@/lib/prisma": { prisma: { checkoutButton: { findFirst: async () => ({ id: "b1", name: "VIP", price: 9.99, currency: "EUR", website: { checkoutTheme: null, locale: "es", owner: { stripeAccountId: "acct_1", deletedAt: null } } }) } } },
    "@/lib/rate-limit": { rateLimit: async () => ({ ok: true }), clientIp: () => "1.1.1.1", tooManyRequests: () => new Response(null, { status: 429 }) },
    "@/lib/checkout-theme": { publicCheckoutTheme: () => null },
  }, { URL });
  const request = new Request("https://quickpay.kotelek.dev/api/checkout-button?website_id=w1&button_id=b1");
  request.nextUrl = new URL(request.url);
  const res = await route.GET(request);
  const data = await res.json();
  assert.equal(data.locale, "es");
  assert.equal(data.labels.buy, "Comprar {name} - {price} {currency}");
  assert.equal(data.labels.close, "Cerrar el pago");
  const script = await readFile(new URL("../public/quickpay.v1.js", import.meta.url), "utf8");
  for (const pattern of [/applyLabels\(data\.labels\)/, /fillLabel\(labels\.buy/, /labels\.cannotPay/, /legalLink\(terms, labels\.noticeTerms\)/]) assert.match(script, pattern);
});

test("the pay page speaks the server language", async () => {
  const page = await loadJsx("src/app/pay/[id]/page.js", {
    "next/image": { default: () => null },
    "@/lib/prisma": {
      prisma: {
        payLink: { findUnique: async () => ({ id: "pl_1", url: "https://checkout.stripe.com/c/pay/cs_1", expiresAt: new Date(Date.now() + 60_000), status: "PENDING", productName: "VIP", guildId: "123456789012345678", sellerId: "u1" }) },
        guild: { findUnique: async () => ({ ownerId: "u1", locale: "pl" }) },
      },
    },
    "@/components/pay/PayShell": { default: ({ children, locale }) => ({ type: "shell", props: { children, locale } }), LockIcon: () => null, discordUrl: () => "", primaryLinkClass: "", secondaryLinkClass: "" },
    "@/components/pay/PayRedirect": { default: () => null },
  });
  const visit = async (search) => render(page.default({ params: Promise.resolve({ id: "pl_1" }), searchParams: Promise.resolve(search) }));
  const nodes = await visit({});
  const text = texts(nodes);
  assert.match(text, /Przechodzisz do bezpiecznej płatności/);
  assert.match(text, /Płacisz za/);
  assert.match(text, /Kupujesz od sprzedawcy/);
  assert.equal(nodes.find((node) => node.type === "shell").props.locale, "pl");

  // The buyer's own choice in the address wins for this visit; an unknown one changes nothing.
  const german = await visit({ lang: "de" });
  assert.equal(german.find((node) => node.type === "shell").props.locale, "de");
  assert.doesNotMatch(texts(german), /Przechodzisz do bezpiecznej płatności/);
  assert.equal((await visit({ lang: "xx" })).find((node) => node.type === "shell").props.locale, "pl");
  const meta = async (search) => page.generateMetadata({ params: Promise.resolve({ id: "pl_1" }), searchParams: Promise.resolve(search) });
  assert.notEqual((await meta({ lang: "de" })).title, (await meta({})).title);
});

test("bot translations keep every placeholder and cover every Discord command description", () => {
  const descriptions = ["Buy a product from this server", "Discount code (optional)", "See what you bought in this server", "Learn how quickpay works", "Get your quickpay dashboard link"];
  for (const english of descriptions) {
    const map = bot.discordLocalizations(english);
    assert.equal(Object.keys(map).length, 17, english);
    for (const value of Object.values(map)) assert.ok(value.length <= 100, english);
  }
  for (const code of bot.BOT_LOCALES) {
    assert.match(bot.tr(code, "Discount code **{code}** will be applied at checkout.", { code: "X1" }), /X1/);
    assert.match(bot.tr(code, "-# You are buying from this server's seller, who is responsible for this purchase and its delivery. quickpay runs the checkout. See the [terms]({terms}) and the [privacy policy]({privacy}).", { terms: "https://t", privacy: "https://p" }), /\(https:\/\/t\)[\s\S]*\(https:\/\/p\)/);
  }
});
