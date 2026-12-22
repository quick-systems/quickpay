import assert from "node:assert/strict";
import crypto from "node:crypto";
import { test } from "node:test";

import { loadModule, ownerWorkspace, storedSecretModule, TEST_SECRET_ENV } from "./helpers.mjs";

const SECRET = `whsec_${"ab".repeat(24)}`;
const HOOK = "https://discord.com/api/webhooks/123456789012345678/AbC-dEf_123456789012345678";

function capture() {
  const lines = [];
  const logger = { ...console, error: (...args) => lines.push(args.join(" ")), warn: (...args) => lines.push(args.join(" ")), info: (...args) => lines.push(args.join(" ")), log: (...args) => lines.push(args.join(" ")) };
  return { lines, logger };
}

test("a stored secret round-trips, is bound to its column and row, and a legacy plain value still reads", async () => {
  const box = await storedSecretModule();
  const sealed = box.sealSecret("websiteWebhookSecret", "web_1", SECRET);
  assert.match(sealed, /^sec1:[0-9a-f]{12}:[A-Za-z0-9_-]+$/);
  assert.ok(!sealed.includes(SECRET) && !sealed.includes("ab".repeat(24)));
  assert.notEqual(box.sealSecret("websiteWebhookSecret", "web_1", SECRET), sealed, "every write uses a fresh IV");
  assert.equal(box.openSecret("websiteWebhookSecret", "web_1", sealed), SECRET);
  assert.equal(box.websiteWebhookSecret({ id: "web_1", webhookSecret: sealed }), SECRET);

  // Rows written before sealing keep working until the migration script seals them.
  assert.equal(box.openSecret("websiteWebhookSecret", "web_1", SECRET), SECRET);
  assert.equal(box.websiteWebhookSecret({ id: "web_1", webhookSecret: SECRET }), SECRET);
  assert.equal(box.openSecret("guildWebhookUrl", "g1", HOOK), HOOK);

  // Nothing to store stays null; a sealed value is never sealed twice.
  assert.equal(box.sealSecret("guildWebhookUrl", "g1", null), null);
  assert.equal(box.sealSecret("guildWebhookUrl", "g1", ""), null);
  assert.equal(box.openSecret("guildWebhookUrl", "g1", null), null);
  assert.throws(() => box.sealSecret("guildWebhookUrl", "g1", sealed), /already sealed/);
  assert.throws(() => box.sealSecret("guildWebhookUrl", "", HOOK), /id of its row/);
  assert.throws(() => box.secretContext("users.password", "u1"), /Unknown stored secret/);
  assert.equal(box.secretContext("tipAnnounceWebhookUrl", "user_1"), "quickpay.tip_settings.announceWebhookUrl:user_1");
});

test("a tampered, moved or foreign-key secret is refused, and the log names the row but never the value", async () => {
  const { lines, logger } = capture();
  const box = await storedSecretModule(TEST_SECRET_ENV, logger);
  const sealed = box.sealSecret("websiteWebhookSecret", "web_1", SECRET);
  const [, kid, data] = sealed.split(":");
  const bytes = Buffer.from(data, "base64url");
  for (const index of [1, 5, 20, bytes.length - 1]) {
    const copy = Buffer.from(bytes);
    copy[index] ^= 1;
    assert.equal(box.openSecret("websiteWebhookSecret", "web_1", `sec1:${kid}:${copy.toString("base64url")}`), null, `byte ${index}`);
  }
  assert.equal(box.openSecret("websiteWebhookSecret", "web_2", sealed), null, "copied to another website");
  assert.equal(box.openSecret("guildWebhookUrl", "web_1", sealed), null, "copied to another column");
  const other = await storedSecretModule({ STORED_SECRETS_KEY: crypto.randomBytes(32).toString("base64") }, logger);
  assert.equal(other.openSecret("websiteWebhookSecret", "web_1", sealed), null, "another key");
  assert.equal(box.openSecret("websiteWebhookSecret", "web_1", "sec1:"), null);
  assert.ok(lines.length >= 7);
  for (const line of lines) {
    assert.match(line, /^stored secret (quickpay\.(websites\.webhookSecret|guilds\.webhookUrl):web_[12]|websiteWebhookSecret) could not be opened/);
    assert.ok(!line.includes(SECRET) && !line.includes(data.slice(0, 24)));
  }
});

test("a rotated key keeps old values readable through STORED_SECRETS_KEY_PREVIOUS, and new values use the new key", async () => {
  const oldKey = crypto.randomBytes(32).toString("base64");
  const newKey = crypto.randomBytes(32).toString("base64");
  const before = await storedSecretModule({ STORED_SECRETS_KEY: oldKey });
  const sealedOld = before.sealSecret("guildWebhookUrl", "g1", HOOK);
  const rotated = await storedSecretModule({ STORED_SECRETS_KEY: newKey, STORED_SECRETS_KEY_PREVIOUS: oldKey }, { ...console, error: () => {} });
  const sealedNew = rotated.sealSecret("guildWebhookUrl", "g1", HOOK);
  assert.notEqual(rotated.sealedKeyId(sealedNew), rotated.sealedKeyId(sealedOld));
  assert.equal(rotated.openSecret("guildWebhookUrl", "g1", sealedOld), HOOK);
  assert.equal(rotated.openSecret("guildWebhookUrl", "g1", sealedNew), HOOK);
  assert.equal(before.openSecret("guildWebhookUrl", "g1", sealedNew), null, "the old key alone cannot open the new value");
  const dropped = await storedSecretModule({ STORED_SECRETS_KEY: newKey }, { ...console, error: () => {} });
  assert.equal(dropped.openSecret("guildWebhookUrl", "g1", sealedOld), null, "once the previous key is dropped");
});

test("the key is STORED_SECRETS_KEY alone: never NEXTAUTH_SECRET, and a missing or invalid key never yields a wrong value", async () => {
  const { lines, logger } = capture();
  const sealed = (await storedSecretModule()).sealSecret("websiteWebhookSecret", "web_1", SECRET);

  // Only NEXTAUTH_SECRET set: new values stay as they are (as before sealing), with one warning; sealed ones do not open.
  const withoutKey = await storedSecretModule({ NEXTAUTH_SECRET: TEST_SECRET_ENV.NEXTAUTH_SECRET }, logger);
  assert.equal(withoutKey.storedSecretsReady(), false);
  assert.equal(withoutKey.sealSecret("guildWebhookUrl", "g1", HOOK), HOOK);
  assert.equal(withoutKey.sealSecret("guildWebhookUrl", "g2", HOOK), HOOK);
  assert.equal(withoutKey.openSecret("websiteWebhookSecret", "web_1", sealed), null);
  assert.equal(lines.filter((line) => line.includes("STORED_SECRETS_KEY is not set")).length, 1);

  // A key that is set but not 32 bytes refuses to store anything rather than storing plain text.
  const invalid = await storedSecretModule({ STORED_SECRETS_KEY: "short" }, logger);
  assert.equal(invalid.storedSecretsReady(), false);
  assert.throws(() => invalid.sealSecret("guildWebhookUrl", "g1", HOOK), /32 bytes/);
  assert.equal(invalid.openSecret("websiteWebhookSecret", "web_1", sealed), null);
  for (const line of lines) assert.ok(!line.includes(SECRET) && !line.includes(TEST_SECRET_ENV.STORED_SECRETS_KEY));
});

test("a webhook is never signed with a secret that is still sealed", async () => {
  const { lines, logger } = capture();
  const hooks = await loadModule("src/lib/deliver-webhook.js", {
    crypto: { default: crypto }, "node:dns": { default: {} }, "node:http": { default: {} }, "node:https": { default: {} },
    "node:dns/promises": { lookup: async () => [] }, "node:net": await import("node:net"),
  }, { process: { env: {} }, Buffer, URL, setTimeout, clearTimeout, console: logger });
  const sealed = (await storedSecretModule()).sealSecret("websiteWebhookSecret", "web_1", SECRET);
  const result = await hooks.attemptWebhook("https://hooks.example.com/qp", sealed, { event: "test", body: "{}" });
  assert.equal(result.ok, false);
  assert.equal(result.reason, "not_configured");
  assert.deepEqual(lines, ["webhook not sent: the signing secret was passed while still sealed"]);
});

test("worker retries and the seller's test event sign with the opened secret, sealed or legacy", async () => {
  const box = await storedSecretModule();
  const dataBox = await loadModule("src/lib/data-box.js", { "node:crypto": crypto }, { process: { env: TEST_SECRET_ENV }, Buffer });
  const calls = [];
  const sender = {
    newEventId: () => "evt_1",
    webhookBody: ({ id, event, data }) => JSON.stringify({ id, event, data }),
    attemptWebhook: async (url, secret) => {
      calls.push(secret);
      return { ok: true, status: 200, host: "hooks.example.com", durationMs: 1 };
    },
  };
  for (const stored of [box.sealSecret("websiteWebhookSecret", "web_1", SECRET), SECRET]) {
    const tx = {
      webhookDeliveryAttempt: { createMany: async () => ({ count: 1 }) },
      webhookDelivery: { update: async () => ({}) },
    };
    const db = {
      website: { findUnique: async ({ where }) => ({ id: where.id, webhookUrl: "https://hooks.example.com/qp", webhookSecret: stored }) },
      $transaction: async (run) => run(tx),
    };
    const lib = await loadModule("src/lib/webhook-deliveries.js", {
      "@/lib/prisma": { prisma: db }, "@/lib/deliver-webhook": sender, "@/lib/data-box": dataBox,
      "@/lib/plan-features": { quickpayLimits: () => ({}), PLAN_FIELDS: {} }, "@/lib/stored-secret": box,
    }, { process: { env: TEST_SECRET_ENV }, Buffer, Math, Date });
    const delivery = { id: "whd_1", websiteId: "web_1", eventId: "evt_1", event: "test", attempts: 0, test: false, payload: dataBox.sealText("{}", "webhook-body:evt_1") };
    assert.equal((await lib.sendClaimed(db, delivery)).ok, true);
  }
  assert.deepEqual(calls, [SECRET, SECRET]);

  // A secret that cannot be opened counts as no secret: nothing is signed with garbage.
  const broken = box.sealSecret("websiteWebhookSecret", "web_other", SECRET);
  const given = [];
  const route = await loadModule("src/app/api/websites/[id]/webhook/test/route.js", {
    "@/lib/workspace": ownerWorkspace("seller_1"),
    "@/lib/prisma": { prisma: { website: { findFirst: async () => ({ id: "web_1", webhookUrl: "https://hooks.example.com/qp", webhookSecret: broken }) } } },
    "@/lib/api": { ok: (data) => Response.json({ error: false, ...data }), fail: (message, status = 400) => Response.json({ error: true, message }, { status }) },
    "@/lib/deliver-webhook": { deliverWebhook: async (url, secret) => (given.push(secret), secret ? { ok: true, status: 200, deliveryId: "whd_2" } : { ok: false, reason: "not_configured" }) },
    "@/lib/stored-secret": await storedSecretModule(TEST_SECRET_ENV, { ...console, error: () => {} }),
  });
  const call = () => route.POST(new Request("https://quickpay.test", { method: "POST" }), { params: Promise.resolve({ id: "web_1" }) });
  assert.equal((await call()).status, 502);
  assert.deepEqual(given, [null]);
});

test("the seller's test event response and the website settings response never carry the signing secret", async () => {
  const sealed = (await storedSecretModule()).sealSecret("websiteWebhookSecret", "web_1", SECRET);
  const given = [];
  const route = await loadModule("src/app/api/websites/[id]/webhook/test/route.js", {
    "@/lib/workspace": ownerWorkspace("seller_1"),
    "@/lib/prisma": { prisma: { website: { findFirst: async () => ({ id: "web_1", webhookUrl: "https://hooks.example.com/qp", webhookSecret: sealed }) } } },
    "@/lib/api": { ok: (data) => Response.json({ error: false, ...data }), fail: (message, status = 400) => Response.json({ error: true, message }, { status }) },
    "@/lib/deliver-webhook": { deliverWebhook: async (url, secret) => (given.push(secret), { ok: true, status: 200, deliveryId: "whd_2" }) },
  });
  const response = await route.POST(new Request("https://quickpay.test", { method: "POST" }), { params: Promise.resolve({ id: "web_1" }) });
  const text = await response.text();
  assert.equal(response.status, 200);
  assert.deepEqual(given, [SECRET]);
  assert.ok(!text.includes(SECRET) && !text.includes(sealed));
});

test("the tip announcement webhook is stored sealed, shown to its seller in plain text and used to post", async () => {
  const box = await storedSecretModule();
  const row = { userId: "user_1", alertToken: "a".repeat(32), announceWebhookUrl: null, testAlertAt: null };
  const posted = [];
  const prisma = {
    user: { findUnique: async () => ({ id: "user_1", deletedAt: null, deletionRequestedAt: null }) },
    tipSettings: {
      update: async ({ data }) => Object.assign(row, data) && { ...row },
      findUnique: async () => ({ ...row }),
    },
  };
  const route = await loadModule("src/app/api/tips/settings/route.js", {
    "@/lib/session": { getSession: async () => ({ user: { id: "user_1" } }) },
    "@/lib/prisma": { prisma },
    "@/lib/api": { ok: (data) => Response.json({ error: false, ...data }), fail: (message, status = 400) => Response.json({ error: true, message }, { status }) },
    "@/lib/discord-webhook": await loadModule("src/lib/discord-webhook.js", {}, { URL }),
    "@/lib/rate-limit": { rateLimit: async () => ({ ok: true }) },
    "@/lib/tips": { newOverlayToken: () => "b".repeat(32), tipSettingsFor: async () => ({ ...row }) },
  }, { AbortSignal, URL, fetch: async (url) => (posted.push(url), new Response("{}")) });
  const send = (method, body) => route[method](new Request("https://quickpay.test/api/tips/settings", { method, body: JSON.stringify(body) }));
  const saved = await (await send("PATCH", { announceWebhookUrl: HOOK })).json();
  assert.equal(saved.settings.announceWebhookUrl, HOOK);
  assert.match(row.announceWebhookUrl, /^sec1:/);
  assert.equal(box.openSecret("tipAnnounceWebhookUrl", "user_1", row.announceWebhookUrl), HOOK);
  assert.equal((await send("POST", { action: "announce-test" })).status, 200);
  assert.deepEqual(posted, [HOOK]);
  const regenerated = await (await send("POST", { action: "regenerate" })).json();
  assert.equal(regenerated.settings.announceWebhookUrl, HOOK);
  assert.equal((await (await send("PATCH", { announceWebhookUrl: "" })).json()).settings.announceWebhookUrl, null);
  assert.equal(row.announceWebhookUrl, null);
});
