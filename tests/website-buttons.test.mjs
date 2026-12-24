import assert from "node:assert/strict";
import { test } from "node:test";

import { json, runEmbed } from "./fake-dom.mjs";
import { checkoutThemeModule, loadModule, workspaceFromSession } from "./helpers.mjs";

const globals = { URL, Math, Symbol, process: { env: {} } };
const api = {
  ok: (data, init) => Response.json({ error: false, ...data }, init),
  fail: (message, status = 400) => Response.json({ error: true, message }, { status }),
};
const session = (id) => ({ getSession: async () => ({ user: { id } }) });
const request = (method, body) => new Request("https://quickpay.test/api", { method, body: JSON.stringify(body) });
const params = (id) => ({ params: Promise.resolve({ id }) });

const buttonInput = () => loadModule("src/lib/button-input.js", {}, globals);
const origin = () => import("../src/lib/origin.js");

function world() {
  const state = {
    websites: [{ id: "web_1", ownerId: "user_1", domain: "https://shop.example", redirectUrl: null }],
    buttons: [{ id: "btn_1", websiteId: "web_1", name: "VIP", price: 5, currency: "PLN", redirectUrl: null }],
  };
  const website = (id) => state.websites.find((w) => w.id === id);
  const prisma = {
    user: { updateMany: async () => ({ count: 1 }), findUnique: async ({ where }) => ({ id: where.id, accountType: "BASIC" }) },
    guildProduct: { count: async () => 0 },
    roleSubscriptionProduct: { count: async () => 0 },
    website: {
      findFirst: async ({ where }) => state.websites.find((w) => w.id === where.id && w.ownerId === where.ownerId) ?? null,
      findUnique: async ({ where }) => state.websites.find((w) => (where.id ? w.id === where.id : w.domain === where.domain)) ?? null,
      updateMany: async ({ where, data }) => {
        const row = state.websites.find((w) => w.id === where.id && w.ownerId === where.ownerId);
        if (!row) return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      },
    },
    checkoutButton: {
      count: async () => state.buttons.length,
      findFirst: async ({ where }) => {
        const row = state.buttons.find((b) => b.id === where.id && website(b.websiteId)?.ownerId === where.website.ownerId);
        return row ? { ...row, website: { domain: website(row.websiteId).domain } } : null;
      },
      create: async ({ data }) => {
        const row = { id: `btn_${state.buttons.length + 1}`, ...data };
        state.buttons.push(row);
        return { id: row.id, name: row.name, price: row.price, currency: row.currency };
      },
      update: async ({ where, data }) => {
        const row = state.buttons.find((b) => b.id === where.id);
        Object.assign(row, data);
        return { id: row.id, name: row.name, price: row.price, currency: row.currency, redirectUrl: row.redirectUrl };
      },
    },
  };
  prisma.$transaction = async (run) => run(prisma);
  return { state, prisma };
}

async function routes(w, userId = "user_1") {
  const deps = {
    "@/lib/session": session(userId),
    "@/lib/workspace": workspaceFromSession(session(userId)),
    "@/lib/prisma": { prisma: w.prisma },
    "@/lib/api": api,
    "@/lib/origin": await origin(),
    "@/lib/button-input": await buttonInput(),
    "@/lib/stripe": { getStripe: () => ({}), isStripeConfigured: () => false },
    "@/lib/website-checkouts": { expireWebsiteCheckouts: async () => ({ expired: 0, open: 0 }) },
  };
  return {
    create: await loadModule("src/app/api/websites/[id]/buttons/route.js", deps, globals),
    button: await loadModule("src/app/api/buttons/[id]/route.js", deps, globals),
    website: await loadModule("src/app/api/websites/[id]/route.js", {
      ...deps,
      "@/lib/deliver-webhook": { webhookTarget: (value) => new URL(value) },
      "@/lib/locales": { isLocale: () => true },
    }, globals),
  };
}

const message = async (response) => (await response.json()).message;

test("button prices follow the same rules as Discord products", async () => {
  const { buttonName, buttonPrice, buttonCurrency } = await buttonInput();
  assert.equal(buttonPrice("9,99", "PLN").value, 9.99);
  assert.equal(buttonPrice(" 12.5 ", "EUR").value, 12.5);
  assert.equal(buttonPrice(2, "USD").value, 2);
  assert.equal(buttonPrice(1.99, "USD").error, "Price must be at least 2.00 USD");
  assert.equal(buttonPrice("abc", "PLN").error, "Price must be at least 2.00 PLN");
  assert.equal(buttonPrice(150, "JPY").error, "Price must be at least 200 JPY");
  assert.equal(buttonPrice(250.5, "JPY").error, "Price in JPY must be a whole number");
  assert.equal(buttonPrice("500", "JPY").value, 500);
  assert.equal(buttonPrice(100000.01, "EUR").error, "Price can be at most 100000");
  assert.equal(buttonPrice({ amount: 5 }, "EUR").error, "Price must be at least 2.00 EUR");
  assert.equal(buttonName("  Starter kit  ").value, "Starter kit");
  assert.equal(buttonName("").error, "Give the button a name");
  assert.equal(buttonName("x".repeat(121)).error, "The name can be at most 120 characters");
  assert.equal(buttonCurrency("jpy").value, "JPY");
  assert.equal(buttonCurrency("XYZ").error, "Unsupported currency");
});

test("creating a button checks the price in its own currency and accepts a decimal comma", async () => {
  const w = world();
  const r = await routes(w);
  const comma = await r.create.POST(request("POST", { name: "Key", price: "9,99", currency: "PLN" }), params("web_1"));
  assert.equal(comma.status, 201);
  assert.equal(w.state.buttons.at(-1).price, 9.99);

  const yen = await r.create.POST(request("POST", { name: "Key", price: 150, currency: "JPY" }), params("web_1"));
  assert.equal(yen.status, 400);
  assert.equal(await message(yen), "Price must be at least 200 JPY");

  const unknown = await r.create.POST(request("POST", { name: "Key", price: 5, currency: "XYZ" }), params("web_1"));
  assert.equal(await message(unknown), "Unsupported currency");

  const fallback = await r.create.POST(request("POST", { name: "Key", price: 5 }), params("web_1"));
  assert.equal(fallback.status, 201);
  assert.equal(w.state.buttons.at(-1).currency, "PLN");
});

test("a button takes one of the 19 languages, or none for the website's, and refuses anything else", async () => {
  const w = world();
  const r = await routes(w);
  const german = await r.create.POST(request("POST", { name: "Key", price: 5, currency: "EUR", locale: "de" }), params("web_1"));
  assert.equal(german.status, 201);
  assert.equal(w.state.buttons.at(-1).locale, "de");
  const inherits = await r.create.POST(request("POST", { name: "Key", price: 5, currency: "EUR" }), params("web_1"));
  assert.equal(inherits.status, 201);
  assert.equal(w.state.buttons.at(-1).locale ?? null, null);
  const count = w.state.buttons.length;
  for (const locale of ["xx", "DE", "", 5]) {
    const refused = await r.create.POST(request("POST", { name: "Key", price: 5, currency: "EUR", locale }), params("web_1"));
    assert.equal(refused.status, 400, String(locale));
    assert.equal(await message(refused), "Unsupported language");
  }
  assert.equal(w.state.buttons.length, count);

  assert.equal((await r.button.PATCH(request("PATCH", { locale: "ja" }), params("btn_1"))).status, 200, "the language can be changed on its own");
  assert.equal(w.state.buttons[0].locale, "ja");
  assert.equal(await message(await r.button.PATCH(request("PATCH", { locale: "pt-BR" }), params("btn_1"))), "Unsupported language");
  assert.equal(w.state.buttons[0].locale, "ja");
  assert.equal((await r.button.PATCH(request("PATCH", { locale: null }), params("btn_1"))).status, 200);
  assert.equal(w.state.buttons[0].locale, null);
});

test("website names are trimmed, capped and cleared through the API", async () => {
  const w = world();
  const r = await routes(w);
  const named = await r.website.PATCH(request("PATCH", { name: "  Blockhaven \n Store " }), params("web_1"));
  assert.equal(named.status, 200);
  assert.equal(w.state.websites[0].name, "Blockhaven Store");

  const long = await r.website.PATCH(request("PATCH", { name: "x".repeat(61) }), params("web_1"));
  assert.equal(long.status, 400);
  assert.equal(await message(long), "The name can be at most 60 characters");
  assert.equal(w.state.websites[0].name, "Blockhaven Store");

  const odd = await r.website.PATCH(request("PATCH", { name: 7 }), params("web_1"));
  assert.equal(await message(odd), "The name must be text");

  const cleared = await r.website.PATCH(request("PATCH", { name: "" }), params("web_1"));
  assert.equal(cleared.status, 200);
  assert.equal(w.state.websites[0].name, null);
});

test("changing only a button's currency checks the stored price again", async () => {
  const w = world();
  const r = await routes(w);
  const yen = await r.button.PATCH(request("PATCH", { currency: "JPY" }), params("btn_1"));
  assert.equal(yen.status, 400);
  assert.equal(await message(yen), "Price must be at least 200 JPY");
  assert.equal(w.state.buttons[0].currency, "PLN");

  const both = await r.button.PATCH(request("PATCH", { currency: "JPY", price: 900 }), params("btn_1"));
  assert.equal(both.status, 200);
  assert.deepEqual([w.state.buttons[0].currency, w.state.buttons[0].price], ["JPY", 900]);

  const empty = await r.button.PATCH(request("PATCH", {}), params("btn_1"));
  assert.equal(await message(empty), "Nothing to update");
  assert.equal((await r.button.PATCH(request("PATCH", { name: "VIP" }), params("btn_404"))).status, 404);
});

test("return addresses must stay on the website's own origin", async () => {
  const w = world();
  const r = await routes(w);
  const offSite = await r.create.POST(request("POST", { name: "Key", price: 5, redirectUrl: "https://evil.example/thanks" }), params("web_1"));
  assert.equal(offSite.status, 400);
  assert.equal(await message(offSite), "The return address must be a full URL on https://shop.example");

  const onSite = await r.create.POST(request("POST", { name: "Key", price: 5, redirectUrl: "https://shop.example/thanks" }), params("web_1"));
  assert.equal(onSite.status, 201);
  assert.equal(w.state.buttons.at(-1).redirectUrl, "https://shop.example/thanks");

  const notText = await r.button.PATCH(request("PATCH", { redirectUrl: 42 }), params("btn_1"));
  assert.equal(notText.status, 400);
  const cleared = await r.button.PATCH(request("PATCH", { redirectUrl: "" }), params("btn_1"));
  assert.equal(cleared.status, 200);
  assert.equal(w.state.buttons[0].redirectUrl, null);

  const siteOff = await r.website.PATCH(request("PATCH", { redirectUrl: "javascript:alert(1)" }), params("web_1"));
  assert.equal(siteOff.status, 400);
  const moved = await r.website.PATCH(request("PATCH", { domain: "https://new.example", redirectUrl: "https://new.example/done" }), params("web_1"));
  assert.equal(moved.status, 200);
  assert.equal(w.state.websites[0].redirectUrl, "https://new.example/done");
});

test("checkout never returns a buyer to a stored address on another origin", async () => {
  const sessions = [];
  const domains = [];
  const button = {
    id: "btn_1",
    name: "VIP",
    price: 10,
    currency: "PLN",
    redirectUrl: "https://evil.example/landing",
    website: { domainVerifiedAt: new Date(0), domain: "https://shop.example", redirectUrl: "https://shop.example/thanks", checkoutTheme: null, locale: "en", owner: { stripeAccountId: "acct_1", accountType: "BASIC", feePercentOverride: null, deletedAt: null } },
  };
  const route = await loadModule("src/app/api/checkout-session/route.js", {
    "@/lib/guilds": { chargesEnabled: async () => true },
    "@/lib/prisma": { prisma: { checkoutButton: { findFirst: async () => button } } },
    "@/lib/stripe": {
      getStripe: () => ({
        checkout: { sessions: { create: async (body) => { sessions.push(body); return { client_secret: "cs_1" }; } } },
        paymentMethodDomains: {
          list: async () => ({ data: [] }),
          create: async (body, options) => { domains.push([body.domain_name, options.stripeAccount]); return { id: "pmd_1" }; },
        },
      }),
      isStripeConfigured: () => true,
      platformApplicationId: () => "ca_1",
    },
    "@/lib/fees": { feePercentForUser: () => 5, applicationFee: () => 50 },
    "@/lib/rate-limit": { currentCount: async () => 0, statusClientAllowed: async () => ({ ok: true }), statusSiteAllowed: async () => ({ ok: true }), rateLimit: async () => ({ ok: true, count: 1 }), clientIp: () => "203.0.113.9", networkKey: (value) => value, tooManyRequests: () => new Response(null, { status: 429 }) },
    "@/lib/origin": { normaliseOrigin: (value) => value },
    "@/lib/currencies": { toMinorUnits: (a) => Math.round(a * 100), fromMinorUnits: (a) => a / 100, MIN_CHARGE_MINOR: 200 },
    "@/lib/buyer-legal": { buyerLegalLinks: () => null },
    "@/lib/checkout-theme": await checkoutThemeModule(),
    "@/lib/locales": { stripeLocale: () => "en" },
  }, { process: { env: {} }, URL, Math });
  const post = (returnUrl) => route.POST(new Request("https://quickpay.test/api/checkout-session", {
    method: "POST",
    body: JSON.stringify({ website_id: "web_1", button_id: "btn_1", ...(returnUrl === undefined ? {} : { return_url: returnUrl }) }),
  }));

  const back = "quickpay_session={CHECKOUT_SESSION_ID}";
  assert.equal((await post("https://shop.example/store?item=1")).status, 200);
  assert.equal(sessions.at(-1).return_url, `https://shop.example/store?item=1&quickpay=paid&${back}`);
  await post("https://shop.example/#/store?quickpay=paid");
  assert.equal(sessions.at(-1).return_url, `https://shop.example/?quickpay=paid&${back}#/store?quickpay=paid`);
  await post("https://other.example/");
  assert.equal(sessions.at(-1).return_url, `https://shop.example/thanks?quickpay=paid&${back}`);
  button.website.redirectUrl = null;
  await post(undefined);
  assert.equal(sessions.at(-1).return_url, `https://shop.example/?quickpay=paid&${back}`);
  assert.deepEqual(domains, [["shop.example", "acct_1"]], "the website domain is registered for wallets once");
  assert.equal(sessions.some((session) => "payment_method_types" in session), false, "payment methods come from the seller's Stripe settings");
});

test("the embed shows yen prices without decimals", async () => {
  const embed = await runEmbed({
    fetch: async () => json({ error: false, button: { id: "btn_1", name: "Gold", price: 1200, currency: "JPY", sellable: true }, theme: null, labels: null }),
  });
  assert.equal(embed.button().textContent, "Buy Gold - 1200 JPY");
});
