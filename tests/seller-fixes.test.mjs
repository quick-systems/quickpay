import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const NO_ROLE_SUBSCRIPTIONS = { handleRoleSubscriptionEvent: async () => false, awaitedRoleSubscriptionPayment: async () => false };

import { checkoutThemeModule, loadModule, ownerWorkspace, workspaceFromSession, storedSecretModule } from "./helpers.mjs";
import { memoryPrisma } from "./memory-prisma.mjs";

const api = {
  ok: (data, init) => Response.json({ error: false, ...data }, init),
  fail: (message, status = 400) => Response.json({ error: true, message }, { status }),
};
const session = (id = "user_1") => ({ getSession: async () => ({ user: { id } }) });
const params = (id) => ({ params: Promise.resolve({ id }) });
const source = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("an expired or failed Discord checkout gives its discount code use back, once", async () => {
  const links = [
    { id: "pl_1", sessionId: "cs_1", status: "PENDING", discountCodeId: "dc_1", discountReleased: false },
    { id: "pl_2", sessionId: "cs_2", status: "PENDING", discountCodeId: "dc_1", discountReleased: false },
  ];
  const code = { id: "dc_1", usedCount: 2 };
  const prisma = {
    payLink: {
      findFirst: async ({ where }) =>
        links.find((l) => (!where.sessionId || l.sessionId === where.sessionId) && (!where.id || l.id === where.id) && (!where.status || where.status.in.includes(l.status))) ?? null,
      updateMany: async ({ where, data }) => {
        const link = links.find((l) => l.id === where.id);
        if (!link || (where.status && !where.status.in.includes(link.status))) return { count: 0 };
        if (where.discountReleased === false && link.discountReleased) return { count: 0 };
        Object.assign(link, data);
        return { count: 1 };
      },
    },
    discountCode: {
      updateMany: async ({ where, data }) => {
        if (where.id !== code.id || !(code.usedCount > where.usedCount.gt)) return { count: 0 };
        code.usedCount -= data.usedCount.decrement;
        return { count: 1 };
      },
    },
    guild: { findFirst: async ({ where }) => (where.id === "guild_1" && where.owner.stripeAccountId === "acct_1" ? { id: "guild_1" } : null) },
  };
  const stripe = { getBaseUrl: () => "https://quickpay.example", getStripe: () => ({}), isStripeConfigured: () => true };
  const payLink = await loadModule("src/lib/pay-link.js", {
    "node:crypto": { randomBytes: () => Buffer.alloc(12) },
    "@/lib/prisma": { prisma },
    "@/lib/stripe": stripe,
    "@/lib/product-codes": { releaseCode: async () => {} },
  }, { Buffer });
  let event;
  const route = await loadModule("src/app/api/webhooks/stripe/route.js", {
    "@/lib/role-subscription-sync": NO_ROLE_SUBSCRIPTIONS,
    "@/lib/prisma": { prisma },
    "@/lib/stripe": { ...stripe, isWebhookConfigured: () => true, platformApplicationId: () => "ca_1", constructWebhookEvent: () => event },
    "@/lib/notify": { notifyGuild: async () => {} },
    "@/lib/deliver-webhook": { deliverWebhook: async () => ({ ok: true }) },
    "@/lib/pay-link": payLink,
    "@/lib/currencies": { fromMinorUnits: (amount) => amount / 100 },
    "@/lib/deliveries": { DISPUTE_RELEASED: ["won", "other"], lockRoleStack: async () => {} },
    "@/lib/subscription": { isQuickpayPro: () => false },
    "@/lib/product-codes": { claimCodeForSale: async () => null, OUT_OF_CODES: "OUT", CODE_PENDING: "PENDING", LIMIT_EXCEEDED: "LIMIT" },
  });
  const send = async (next) => {
    event = next;
    return route.POST(new Request("https://quickpay.example/api/webhooks/stripe", { method: "POST", body: "{}" }));
  };

  const expired = { type: "checkout.session.expired", account: "acct_1", data: { object: { id: "cs_1" } } };
  assert.equal((await send(expired)).status, 200);
  await send(expired);
  assert.equal(code.usedCount, 1);
  assert.equal(links[0].status, "EXPIRED");

  await send({ type: "checkout.session.async_payment_failed", account: "acct_1", data: { object: { id: "cs_2", metadata: { guild_id: "guild_1" } } } });
  assert.equal(code.usedCount, 0);
  await send({ type: "checkout.session.expired", account: "acct_1", data: { object: { id: "cs_2" } } });
  assert.equal(code.usedCount, 0);

  const readme = await source("README.md");
  for (const name of ["checkout.session.expired", "checkout.session.async_payment_failed"]) assert.ok(readme.includes(`\`${name}\``), name);
});

function stripeWith(sessions, { failExpire = [], listError = null } = {}) {
  const calls = { expired: [], listed: 0 };
  const stripe = {
    checkout: {
      sessions: {
        list: async (query, options) => {
          calls.listed += 1;
          if (listError) throw listError;
          assert.equal(query.status, "open");
          assert.equal(options.stripeAccount, "acct_1");
          return { data: sessions, has_more: false };
        },
        expire: async (id) => {
          if (failExpire.includes(id)) throw new Error("session is complete");
          calls.expired.push(id);
          return { id, status: "expired" };
        },
        retrieve: async (id) => ({ id, status: failExpire.includes(id) ? "complete" : "expired" }),
      },
    },
  };
  return { stripe, calls };
}

async function websiteRoute({ website, stripe }) {
  const removed = [];
  const prisma = {
    website: {
      findFirst: async ({ where }) => (website && where.id === website.id && where.ownerId === "user_1" ? website : null),
      deleteMany: async ({ where }) => {
        removed.push(where.id);
        return { count: 1 };
      },
    },
  };
  const route = await loadModule("src/app/api/websites/[id]/route.js", {
    "@/lib/session": session(),
    "@/lib/workspace": workspaceFromSession(session()),
    "@/lib/prisma": { prisma },
    "@/lib/api": api,
    "@/lib/origin": await import("../src/lib/origin.js"),
    "@/lib/deliver-webhook": { webhookTarget: (value) => new URL(value) },
    "@/lib/locales": { isLocale: () => true },
    "@/lib/stripe": { getStripe: () => stripe, isStripeConfigured: () => true },
    "@/lib/website-checkouts": await loadModule("src/lib/website-checkouts.js", {}, { Math }),
  }, { URL, Math });
  return { route, removed };
}

const openSession = (id, websiteId, buttonId = "btn_1") => ({ id, metadata: { website_id: websiteId, button_id: buttonId } });
const del = (route, id = "web_1") => route.DELETE(new Request("https://quickpay.test/api", { method: "DELETE" }), params(id));

test("deleting a website first closes the checkouts still open on it", async () => {
  const website = { id: "web_1", subscribed: false, subscriptionId: null, owner: { stripeAccountId: "acct_1" } };
  const { stripe, calls } = stripeWith([openSession("cs_a", "web_1"), openSession("cs_b", "web_other"), openSession("cs_c", "web_1", "btn_2")]);
  const { route, removed } = await websiteRoute({ website, stripe });
  const res = await del(route);
  assert.equal(res.status, 200);
  assert.deepEqual(calls.expired, ["cs_a", "cs_c"]);
  assert.deepEqual(removed, ["web_1"]);
  assert.equal((await del(route, "web_404")).status, 404);
});

test("a website is not deleted while someone is paying on it, while Stripe cannot be checked, or with a legacy subscription", async () => {
  const website = { id: "web_1", subscribed: false, subscriptionId: null, owner: { stripeAccountId: "acct_1" } };
  const paying = await websiteRoute({ website, stripe: stripeWith([openSession("cs_a", "web_1")], { failExpire: ["cs_a"] }).stripe });
  const busy = await del(paying.route);
  assert.equal(busy.status, 409);
  assert.match((await busy.json()).message, /paying on this website right now/);
  assert.deepEqual(paying.removed, []);

  const down = await websiteRoute({ website, stripe: stripeWith([], { listError: new Error("stripe down") }).stripe });
  assert.equal((await del(down.route)).status, 502);
  assert.deepEqual(down.removed, []);

  const legacy = await websiteRoute({ website: { ...website, subscribed: true, subscriptionId: "sub_1" }, stripe: stripeWith([]).stripe });
  assert.equal((await del(legacy.route)).status, 409);
  assert.deepEqual(legacy.removed, []);

  const noStripe = await websiteRoute({ website: { ...website, owner: { stripeAccountId: null } }, stripe: stripeWith([], { listError: new Error("never called") }).stripe });
  assert.equal((await del(noStripe.route)).status, 200);
  assert.deepEqual(noStripe.removed, ["web_1"]);
});

test("editing a button's name, price or currency closes its open checkouts; other edits do not", async () => {
  const button = { id: "btn_1", name: "VIP", price: 10, currency: "PLN", website: { id: "web_1", domain: "https://shop.example", owner: { stripeAccountId: "acct_1" } } };
  const { stripe, calls } = stripeWith([openSession("cs_a", "web_1"), openSession("cs_b", "web_1", "btn_2")]);
  const prisma = {
    checkoutButton: {
      findFirst: async ({ where }) => (where.id === button.id ? { ...button } : null),
      update: async ({ data }) => ({ id: button.id, name: data.name ?? button.name, price: data.price ?? button.price, currency: data.currency ?? button.currency, redirectUrl: data.redirectUrl ?? null }),
      delete: async () => ({}),
    },
  };
  const route = await loadModule("src/app/api/buttons/[id]/route.js", {
    "@/lib/session": session(),
    "@/lib/workspace": workspaceFromSession(session()),
    "@/lib/prisma": { prisma },
    "@/lib/api": api,
    "@/lib/button-input": await loadModule("src/lib/button-input.js", {}, { Math }),
    "@/lib/origin": await import("../src/lib/origin.js"),
    "@/lib/stripe": { getStripe: () => stripe, isStripeConfigured: () => true },
    "@/lib/website-checkouts": await loadModule("src/lib/website-checkouts.js", {}, { Math }),
  }, { URL, Math });
  const patch = (body) => route.PATCH(new Request("https://quickpay.test/api", { method: "PATCH", body: JSON.stringify(body) }), params("btn_1"));

  const same = await (await patch({ name: "VIP", price: "10" })).json();
  assert.equal(same.closedCheckouts, 0);
  assert.equal(calls.listed, 0);
  assert.equal((await (await patch({ redirectUrl: "https://shop.example/thanks" })).json()).closedCheckouts, 0);
  assert.equal(calls.listed, 0);

  const repriced = await (await patch({ price: "12,50" })).json();
  assert.equal(repriced.button.price, 12.5);
  assert.equal(repriced.closedCheckouts, 1);
  assert.deepEqual(calls.expired, ["cs_a"]);

  assert.equal((await route.DELETE(new Request("https://quickpay.test/api", { method: "DELETE" }), params("btn_1"))).status, 200);
  assert.deepEqual(calls.expired, ["cs_a", "cs_a"]);
});

test("the dashboard offers Delete website and Edit with the API's own checks", async () => {
  const page = await source("src/app/dash/websites/[id]/page.js");
  assert.match(page, /<DeleteWebsite /);
  const remove = await source("src/components/dash/DeleteWebsite.js");
  assert.match(remove, /method: "DELETE"/);
  assert.match(remove, /destructive: true/);
  const buttons = await source("src/components/dash/WebsiteButtons.js");
  assert.match(buttons, /method: "PATCH"/);
  assert.match(buttons, /from "@\/lib\/button-input"/);
});

test("website buttons are unavailable and refuse checkout until Stripe accepts payments", async () => {
  let ready = false;
  const owner = { stripeAccountId: "acct_1", deletedAt: null };
  const buttonRoute = await loadModule("src/app/api/checkout-button/route.js", {
    "@/lib/affiliate-visits": { countAffiliateVisitSafely: async () => false },
    "@/lib/guilds": { chargesEnabled: async (account) => account === "acct_1" && ready },
    "@/lib/prisma": { prisma: { checkoutButton: { findFirst: async () => ({ id: "btn_1", name: "VIP", price: 5, currency: "PLN", website: { checkoutTheme: null, locale: "en", domainVerifiedAt: new Date(0), owner } }) } } },
    "@/lib/rate-limit": { currentCount: async () => 0, statusClientAllowed: async () => ({ ok: true }), statusSiteAllowed: async () => ({ ok: true }), rateLimit: async () => ({ ok: true }), clientIp: () => "1.1.1.1", tooManyRequests: () => null },
    "@/lib/checkout-theme": { publicCheckoutTheme: () => null },
  }, { URL });
  const url = new URL("https://quickpay.example/api/checkout-button?website_id=web_1&button_id=btn_1");
  const sellable = async () => (await (await buttonRoute.GET(Object.assign(new Request(url), { nextUrl: url }))).json()).button.sellable;
  assert.equal(await sellable(), false);

  let created = 0;
  const sessionRoute = await loadModule("src/app/api/checkout-session/route.js", {
    "@/lib/guilds": { chargesEnabled: async () => ready },
    "@/lib/prisma": { prisma: { checkoutButton: { findFirst: async () => ({ id: "btn_1", name: "VIP", price: 5, currency: "PLN", redirectUrl: null, website: { domainVerifiedAt: new Date(0), domain: "https://shop.example", redirectUrl: null, checkoutTheme: null, locale: "en", owner: { ...owner, accountType: "BASIC", feePercentOverride: null } } }) } } },
    "@/lib/stripe": { getStripe: () => ({ checkout: { sessions: { create: async () => { created += 1; return { client_secret: "cs_secret" }; } } } }), isStripeConfigured: () => true, platformApplicationId: () => "ca_1" },
    "@/lib/fees": { feePercentForUser: () => 5, applicationFee: () => 25 },
    "@/lib/rate-limit": { currentCount: async () => 0, statusClientAllowed: async () => ({ ok: true }), statusSiteAllowed: async () => ({ ok: true }), rateLimit: async () => ({ ok: true, count: 1 }), clientIp: () => "203.0.113.1", networkKey: (value) => value, tooManyRequests: () => new Response(null, { status: 429 }) },
    "@/lib/origin": { normaliseOrigin: (value) => value },
    "@/lib/currencies": { toMinorUnits: (a) => Math.round(a * 100), fromMinorUnits: (a) => a / 100, MIN_CHARGE_MINOR: 200 },
    "@/lib/buyer-legal": { buyerLegalLinks: () => null },
    "@/lib/checkout-theme": await checkoutThemeModule(),
    "@/lib/locales": { stripeLocale: () => "en" },
  }, { process: { env: {} }, URL, Math });
  const post = () => sessionRoute.POST(new Request("https://quickpay.example/api/checkout-session", { method: "POST", body: JSON.stringify({ website_id: "web_1", button_id: "btn_1" }) }));
  const refused = await post();
  assert.equal(refused.status, 409);
  assert.equal((await refused.json()).message, "This website cannot take payments yet");
  assert.equal(created, 0);

  ready = true;
  assert.equal(await sellable(), true);
  assert.equal((await post()).status, 200);
  assert.equal(created, 1);
});

test("sale alert webhook URLs from Discord, Canary, PTB and discordapp.com are accepted and stored on discord.com", async () => {
  const { discordWebhookUrl } = await loadModule("src/lib/discord-webhook.js", {}, { URL });
  const id = "123456789012345678";
  const token = "AbC-dEf_123456789012345678";
  for (const host of ["discord.com", "canary.discord.com", "ptb.discord.com", "discordapp.com", "canary.discordapp.com", "ptb.discordapp.com"]) {
    assert.equal(discordWebhookUrl(`https://${host}/api/webhooks/${id}/${token}`), `https://discord.com/api/webhooks/${id}/${token}`, host);
  }
  assert.equal(discordWebhookUrl(`https://discord.com/api/v10/webhooks/${id}/${token}?wait=true&thread_id=987654321098765432`), `https://discord.com/api/webhooks/${id}/${token}?thread_id=987654321098765432`);
  for (const bad of [
    `http://discord.com/api/webhooks/${id}/${token}`,
    `https://discord.com:8443/api/webhooks/${id}/${token}`,
    `https://user:pass@discord.com/api/webhooks/${id}/${token}`,
    `https://evil.example/api/webhooks/${id}/${token}`,
    `https://discord.com.evil.example/api/webhooks/${id}/${token}`,
    `https://evildiscord.com/api/webhooks/${id}/${token}`,
    `https://discord.com/api/webhooks/${id}/${token}/../../users/@me`,
    `https://discord.com/api/channels/${id}/messages`,
    `https://discord.com/api/webhooks/abc/${token}`,
    "not a url",
    null,
  ]) {
    assert.equal(discordWebhookUrl(bad), null, String(bad));
  }

  const updates = [];
  const route = await loadModule("src/app/api/guilds/[id]/route.js", {
    "@/lib/session": session("u1"),
    "@/lib/workspace": workspaceFromSession(session("u1")),
    "@/lib/prisma": { prisma: { guild: { update: async ({ data }) => (updates.push(data), { id: "g1", ...data }) } } },
    "@/lib/api": api,
    "@/lib/guilds": { assertGuildManager: async () => true },
  }, { URL });
  const patch = (body) => route.PATCH(new Request("https://quickpay.test/api", { method: "PATCH", body: JSON.stringify(body) }), params("g1"));
  const saved = await patch({ webhookUrl: `https://canary.discord.com/api/webhooks/${id}/${token}` });
  assert.equal(saved.status, 200);
  // Stored sealed to this server, shown back to the seller in plain text.
  assert.match(updates.at(-1).webhookUrl, /^sec1:/);
  assert.ok(!updates.at(-1).webhookUrl.includes(token));
  assert.equal((await storedSecretModule()).openSecret("guildWebhookUrl", "g1", updates.at(-1).webhookUrl), `https://discord.com/api/webhooks/${id}/${token}`);
  assert.equal((await saved.json()).guild.webhookUrl, `https://discord.com/api/webhooks/${id}/${token}`);
  assert.equal((await patch({ webhookUrl: "https://hooks.slack.com/services/x" })).status, 400);
  assert.equal((await patch({ webhookUrl: "" })).status, 200);
  assert.equal(updates.at(-1).webhookUrl, null);

  const sent = [];
  const notify = await loadModule("src/lib/notify.js", {
    "@/lib/prisma": { prisma: { guild: { findUnique: async () => ({ notifyOnSale: true, webhookUrl: `https://ptb.discordapp.com/api/webhooks/${id}/${token}`, notifications: null }) } } },
  }, { AbortSignal, URL, fetch: async (url, init) => { sent.push([url, init]); return new Response("{}"); } });
  await notify.notifyGuild("g1", "paymentSuccess", { title: "t", description: "d" });
  assert.equal(sent[0][0], `https://discord.com/api/webhooks/${id}/${token}`);
  assert.equal(sent[0][1].redirect, "error");
});

test("the Failed payment alert describes what it really reports", async () => {
  const card = await source("src/components/dash/GuildNotifications.js");
  assert.match(card, /label: msg\("Failed payment"\), desc: msg\("A delayed payment such as a bank debit failed, or a paid order is out of codes or over the buyer limit\."\)/);
  assert.doesNotMatch(card, /declined or errored/);
  const webhook = await source("src/app/api/webhooks/stripe/route.js");
  assert.match(webhook, /"checkout\.session\.async_payment_failed"\) \{\n\s+await handleFailed\(event\);/);
  const alerts = [...webhook.matchAll(/notifyGuild\([^,]+, "paymentFailed", \{\s+title: "([^"]+)"/g)].map((m) => m[1]).sort();
  assert.deepEqual(alerts, ["Order over the buyer limit", "Out of codes", "Payment failed"]);
});

test("the free plan is called Free everywhere and paid plans only claim what they give", async () => {
  for (const path of ["src/app/dash/account/page.js", "src/app/dash/payouts/page.js", "src/app/page.js", "src/components/admin/AdminPanel.js", "src/content/docs.js"]) {
    const text = await source(path);
    assert.doesNotMatch(text, /"Basic"|>Basic<|Basic plan|Basic rate|PRO_PRICE_MONTHLY|PRO_FEE_PERCENT/, path);
  }
  const plans = await source("src/lib/plans.js");
  assert.match(plans, /name: "Free"/);
  const home = await source("src/app/page.js");
  assert.match(home, /<PricingPlans cards=\{planCards\(PLANS, t\)\} \/>/);
  assert.doesNotMatch(home, /analytics history/);
  const copy = home + (await source("src/components/PricingPlans.js")) + (await source("src/content/docs.js")) + (await source("src/components/dash/PlanActions.js"));
  assert.doesNotMatch(copy, /pays for itself|worth it above|break.even/i);
  assert.doesNotMatch(copy, /\u2014/);
});

test("payout DMs exist in every language with the server name in them", async () => {
  const { payoutNotice, NOTICE_TEXT, PAYOUT_NOTICE_KINDS } = await loadModule("src/lib/notice-i18n.js", {}, { Intl, URL, Math, JSON });
  const { LOCALE_CODES } = await loadModule("src/lib/locales.js", {}, { Intl });
  const keys = Object.keys(NOTICE_TEXT.en);
  for (const code of LOCALE_CODES) {
    assert.deepEqual(Object.keys(NOTICE_TEXT[code] ?? {}).sort(), [...keys].sort(), code);
    for (const type of Object.keys(PAYOUT_NOTICE_KINDS)) {
      const notice = payoutNotice(type, "Blockhaven", code);
      assert.ok(notice.body.includes("Blockhaven"), `${code} ${type}`);
      assert.ok(!/\{\w+\}/.test(notice.title + notice.body), `${code} ${type}`);
      assert.ok(notice.title.length <= 100 && notice.body.length <= 1500);
      if (code !== "en") assert.notEqual(notice.body, payoutNotice(type, "Blockhaven", "en").body, `${code} ${type}`);
    }
  }
  assert.equal(payoutNotice("received", "", "en").body.includes("your Discord server"), true);
  assert.deepEqual(
    JSON.parse(JSON.stringify(payoutNotice("declined", "Blockhaven", "pl"))),
    { kind: "payouts_offer_declined", title: "Przekazanie odrzucone", body: "Twoje przekazanie wypłat serwera Blockhaven zostało odrzucone. Wypłaty nadal trafiają do Ciebie." }
  );
  const route = await source("src/app/api/guilds/[id]/payouts/route.js");
  assert.match(route, /payoutNotice\(type, server\.name, server\.locale\)/);
  assert.match(route, /select: \{ name: true, locale: true \}/);
});

test("handover DMs written in English by account deletion go out in the server's language", async () => {
  const at = new Date("2026-12-01T10:00:00.000Z");
  const db = memoryPrisma({
    userNotice: [
      { id: "ntc_1", discordUserId: "111", kind: "payouts_offer_declined", title: "Handover declined", body: "Your payout handover for Blockhaven was declined. Payouts keep going to you.", createdAt: at, sentAt: null, attempts: 0, nextAttemptAt: null },
      { id: "ntc_2", discordUserId: "111", kind: "payouts_offer_expired", title: "Handover expired", body: "Your payout handover for your Discord server expired before it was accepted. Payouts keep going to you.", createdAt: at, sentAt: null, attempts: 0, nextAttemptAt: null },
      { id: "ntc_3", discordUserId: "222", kind: "payouts_offer_declined", title: "Handover declined", body: "Your payout handover for Other was declined. Payouts keep going to you.", createdAt: at, sentAt: null, attempts: 0, nextAttemptAt: null },
    ],
    account: [{ id: "acc_1", provider: "discord", providerAccountId: "111", userId: "user_1" }, { id: "acc_2", provider: "discord", providerAccountId: "222", userId: "user_2" }],
    guildPayoutEvent: [
      { id: "ev_1", guildId: "g_pl", action: "decline", fromUserId: "user_1", createdAt: at },
      { id: "ev_2", guildId: "g_de", action: "expire", fromUserId: "user_1", createdAt: at },
      { id: "ev_3", guildId: "g_en", action: "decline", fromUserId: "user_2", createdAt: at },
    ],
    guild: [{ id: "g_pl", locale: "pl" }, { id: "g_de", locale: "de" }, { id: "g_en", locale: "en" }],
  });
  const notices = await loadModule("src/lib/notices.js", { "@/lib/prisma": { prisma: db.prisma } });
  const rows = await notices.dueNotices(new Date("2026-12-02T00:00:00.000Z"));
  const byId = Object.fromEntries(rows.map((row) => [row.id, row]));
  assert.equal(byId.ntc_1.title, "Przekazanie odrzucone");
  assert.match(byId.ntc_1.body, /serwera Blockhaven/);
  assert.equal(byId.ntc_2.title, "Übergabe abgelaufen");
  assert.match(byId.ntc_2.body, /den Server Discord/);
  assert.equal(byId.ntc_3.body, "Your payout handover for Other was declined. Payouts keep going to you.");
});

test("the sales CSV writes yen without decimals and other currencies with two", async () => {
  const sale = (currency, amount) => ({
    createdAt: new Date("2026-01-01T00:00:00Z"), source: "WEBSITE", itemName: "VIP", amount, currency,
    customerEmail: null, refundedAt: null, website: { domain: "https://shop.example" }, disputeId: null, disputeOutcome: null,
  });
  const { GET } = await loadModule("src/app/api/sales/export/route.js", {
    "@/lib/workspace": ownerWorkspace("seller_1"),
    "@/lib/prisma": { prisma: { sale: { findMany: async () => [sale("JPY", 1200), sale("PLN", 9.5)] } } },
    "@/lib/sales-csv": await loadModule("src/lib/sales-csv.js", { "@/components/dash/sales/status": { deliveryStatus: () => "" } }),
  });
  const [, yen, zloty] = (await (await GET()).text()).split("\n");
  assert.match(yen, /,"1200","JPY",/);
  assert.match(zloty, /,"9\.50","PLN",/);
});

test("the website page lists the products first and keeps rare and destructive actions in one menu", async () => {
  const list = await source("src/components/dash/WebsiteButtons.js");
  // The form opens from "New product", and by itself only while there is nothing to list.
  assert.match(list, /const showForm = adding \|\| empty;/);
  assert.match(list, /\{showForm && \(\s*<form id="new-product"/);
  assert.match(list, /t\("New product"\)/);
  assert.match(list, /<ProductRowMenu [^>]*onDelete=\{\(\) => remove\(button\)\}/);
  const manager = await source("src/components/dash/ProductManager.js");
  const menu = manager.slice(manager.indexOf("export function ProductRowMenu"), manager.indexOf("export function ProductRowChart"));
  const items = [...menu.matchAll(/onClick=\{\(\) => pick\(/g)];
  assert.equal(items.length, 5);
  assert.ok(menu.indexOf("pick(onDelete)") > menu.indexOf("pick(copyId)"), "Delete is the last item");
});

test("the notice about adding products again goes away once it is done, and money never counts up from zero", async () => {
  const overview = await source("src/app/dash/page.js");
  assert.match(overview, /isLegacyAccount\(user\) && !\(stripeReady && productCount \+ buttonCount > 0\) && <MigrationNotice/);
  for (const path of ["src/app/dash/page.js", "src/components/dash/ui.js", "src/components/dash/guild/GuildWorkspace.js"]) {
    assert.doesNotMatch(await source(path), /CountUp|requestAnimationFrame/, path);
  }
});
