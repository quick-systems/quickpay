import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import vm from "node:vm";

import { loadModule } from "./helpers.mjs";
import { memoryPrisma } from "./memory-prisma.mjs";

const globals = { Intl, Math, JSON, URL, RegExp, String, Number, Array, Object, Date, Map, Set };
const plain = (value) => JSON.parse(JSON.stringify(value));
const settingsLib = () => loadModule("src/lib/overlay-settings.js", {}, globals);
const tipFeed = () => loadModule("src/lib/tip-feed.js", {}, globals);
const goalProgressLib = () => loadModule("src/lib/goal-progress.js", {}, globals);

const ALERT_TOKEN = "StreamAlertToken0000000000000000";
const LIST_TOKEN = "StreamSupportersToken00000000000";
const PRO = { accountType: "PRO", grantedPlan: null, grantedPlanUntil: null };
const BASIC = { accountType: "BASIC", grantedPlan: null, grantedPlanUntil: null };

const api = {
  ok: (data, init) => Response.json({ error: false, ...data }, init),
  fail: (message, status = 400) => Response.json({ error: true, message }, { status }),
};

// A sale carries the buyer's email and Discord id; none of it may ever reach a public feed.
function sale(id, amount, currency = "EUR", extra = {}) {
  return { id, amount, currency, itemName: "Tip jar", refundedAt: null, disputeOutcome: null, buyerEmail: `${id}@example.com`, discordUserId: "123456789012345678", ...extra };
}

function streamDb({ owner = PRO, overlay = null, tips = [], sales = [], testAlertAt = null, supportersTestAt = null } = {}) {
  return withTables(memoryPrisma(
    {
      user: [{ id: "user_1", email: "seller@example.com", deletedAt: null, ...owner }],
      tipSettings: [{ userId: "user_1", alertToken: ALERT_TOKEN, supportersToken: LIST_TOKEN, overlay, testAlertAt, supportersTestAt }],
      tip: tips,
      sale: sales,
    },
    { tip: { sale: ["sale", "saleId"] } }
  ));
}

function withTables({ prisma, tables, calls }) {
  prisma.tables = tables;
  prisma.calls = calls;
  return prisma;
}

test("overlay settings fall back to defaults for anything stored that is missing, hostile or out of range", async () => {
  const { readOverlay, DEFAULT_OVERLAY } = await settingsLib();
  assert.deepEqual(plain(readOverlay(null)), plain(DEFAULT_OVERLAY));
  const hostile = readOverlay({
    alerts: { position: "</style><script>", align: 7, duration: 999, minAmount: -5, template: "visit https://evil.example now", sound: "yes", soundName: "../../x.mp3", volume: 1000 },
    colors: { accent: "red;}body{display:none", background: "url(https://evil.example)", text: "#FFF" },
    privacy: { names: "email", hideAmounts: "true", blockedWords: ["ok", "two words", 5, "x".repeat(40), "OK"] },
    supporters: { count: 99, mode: "all", ticker: 1 },
    __proto__: { polluted: true },
  });
  assert.deepEqual(plain(hostile), {
    ...plain(DEFAULT_OVERLAY),
    privacy: { ...plain(DEFAULT_OVERLAY.privacy), blockedWords: ["ok"] },
  });
  assert.equal({}.polluted, undefined);
});

test("saving overlay settings validates every field and cleans the template", async () => {
  const { parseOverlaySettings, TEMPLATE_MAX } = await settingsLib();
  const good = parseOverlaySettings({
    alerts: { position: "top-right", align: "center", duration: 12, minAmount: "2,50", template: "  {name}\u0000 tipped​ {amount}! ", sound: true, soundName: "coin", volume: 40 },
    colors: { accent: "#FF0000", background: "#00000080", text: "#fafafa" },
    privacy: { names: "first", hideAmounts: true, hideMessages: false, blockedWords: "Spoiler, spoiler\nboss" },
    supporters: { count: 10, mode: "top", ticker: true },
  });
  assert.equal(good.error, undefined);
  assert.deepEqual(plain(good.value), {
    alerts: { position: "top-right", align: "center", duration: 12, minAmount: 2.5, template: "{name} tipped {amount}!", sound: true, soundName: "coin", volume: 40 },
    colors: { accent: "#ff0000", background: "#00000080", text: "#fafafa" },
    privacy: { names: "first", hideAmounts: true, hideMessages: false, blockedWords: ["spoiler", "boss"] },
    supporters: { count: 10, mode: "top", ticker: true },
  });

  const refused = [
    [{ alerts: { position: "middle" } }, "Pick a position for the alert"],
    [{ alerts: { duration: 3 } }, "An alert can stay on screen for 4 to 30 seconds"],
    [{ alerts: { minAmount: "lots" } }, "The minimum amount for an alert must be a number from 0 to 100000"],
    [{ alerts: { template: "{name} {email}" } }, "The alert message can only use the name, amount, message and product placeholders"],
    [{ alerts: { template: "{constructor}" } }, "The alert message can only use the name, amount, message and product placeholders"],
    [{ alerts: { template: "join discord.gg/abc" } }, "Links are not allowed in the alert message"],
    [{ alerts: { template: "x".repeat(TEMPLATE_MAX + 1) } }, `The alert message can be at most ${TEMPLATE_MAX} characters`],
    [{ alerts: { soundName: "https://evil.example/a.mp3" } }, "Pick one of the built-in sounds"],
    [{ alerts: { volume: 101 } }, "The volume must be a whole number from 0 to 100"],
    [{ colors: { accent: "red" } }, "Colors must be hex values like #b66dff"],
    [{ colors: { text: "#ffffff80" } }, "Colors must be hex values like #b66dff"],
    [{ privacy: { names: "email" } }, "Pick how supporter names are shown"],
    [{ privacy: { blockedWords: ["two words"] } }, "List hidden words one at a time, without spaces"],
    [{ privacy: { blockedWords: Array.from({ length: 51 }, (_, i) => `w${i}`) } }, "Hide at most 50 words"],
    [{ supporters: { count: 2 } }, "Show from 3 to 20 supporters"],
    [{ supporters: { count: 21 } }, "Show from 3 to 20 supporters"],
    [{ supporters: { mode: "all" } }, "Pick recent or top supporters"],
    [{ secrets: {} }, "Unknown overlay setting"],
    ["nope", "Overlay settings must be an object"],
  ];
  for (const [input, error] of refused) assert.equal(parseOverlaySettings(input).error, error, JSON.stringify(input));

  const partial = parseOverlaySettings({ privacy: { hideMessages: true } }, good.value);
  assert.equal(partial.value.alerts.template, "{name} tipped {amount}!", "fields not sent keep their stored value");
  assert.equal(partial.value.privacy.hideMessages, true);
});

test("privacy settings decide what a tip shows, and only the typed name and message are ever read", async () => {
  const { displayTip } = await settingsLib();
  const tip = { name: "Jan Kowalski", message: "great spoiler, boss", amount: "12.50", currency: "PLN", email: "jan@example.com", discordUserId: "123" };
  assert.deepEqual(plain(displayTip(tip)), { name: "Jan Kowalski", message: "great spoiler, boss", amount: 12.5, currency: "PLN" });
  assert.equal(displayTip(tip, { names: "first", blockedWords: [] }).name, "Jan");
  assert.equal(displayTip(tip, { names: "anonymous", blockedWords: [] }).name, null);
  assert.deepEqual(plain(displayTip(tip, { names: "full", hideAmounts: true, hideMessages: true, blockedWords: [] })), { name: "Jan Kowalski", message: null, amount: null, currency: null });
  assert.equal(displayTip(tip, { names: "full", blockedWords: ["spoil", "BOSS"] }).message, "great s******, b***", "seller words hide prefixes of four letters or more, in any case");
  assert.equal(displayTip({ ...tip, message: "a spoon" }, { names: "full", blockedWords: ["spo"] }).message, "a spoon", "short words only hide themselves");
  assert.equal(displayTip({ ...tip, name: "kurwa" }, { names: "full", blockedWords: [] }).name, "k****", "the built-in filter still applies");
  assert.equal(displayTip({ ...tip, hidden: true }).message, null, "a message the seller hid stays hidden");
});

test("feeds never carry emails or Discord ids, even when the database hands back whole rows", async () => {
  const { alertFeed, supportersFeed } = await tipFeed();
  const now = Date.parse("2026-12-15T12:00:00Z");
  const sales = [sale("sale_1", 5), sale("sale_2", 20)];
  const tips = [
    { id: "tip_1", sellerId: "user_1", saleId: "sale_1", name: "Ala", message: "hi", hidden: false, createdAt: new Date(now - 60_000) },
    { id: "tip_2", sellerId: "user_1", saleId: "sale_2", name: null, message: null, hidden: false, createdAt: new Date(now - 30_000) },
  ];
  const db = streamDb({ tips, sales, overlay: { supporters: { mode: "recent", count: 5 } } });
  const alerts = await alertFeed(db, ALERT_TOKEN, now);
  const list = await supportersFeed(db, LIST_TOKEN, now);
  for (const feed of [alerts, list]) {
    const text = JSON.stringify(feed);
    assert.ok(!/example\.com|123456789012345678|user_1|sale_/.test(text), text);
  }
  const tipCalls = db.calls.filter((entry) => entry.model === "tip");
  assert.ok(tipCalls.length >= 2);
  for (const call of tipCalls) {
    assert.deepEqual(Object.keys(call.args?.select?.sale?.select ?? {}).filter((key) => !["amount", "currency", "itemName"].includes(key)), []);
  }

  // A database that ignores select and returns every column still leaks nothing.
  const leaky = {
    tipSettings: { findUnique: async () => ({ userId: "user_1", testAlertAt: null, supportersTestAt: null, overlay: null }) },
    user: { findUnique: async () => ({ deletedAt: null, email: "seller@example.com", ...PRO }) },
    tip: { findMany: async () => tips.map((tip) => ({ ...tip, buyerEmail: "buyer@example.com", sale: sales.find((row) => row.id === tip.saleId) })) },
  };
  const loose = JSON.stringify([await alertFeed(leaky, ALERT_TOKEN, now), await supportersFeed(leaky, LIST_TOKEN, now)]);
  assert.ok(!/example\.com|123456789012345678/.test(loose), loose);
});

test("the alert feed applies the minimum amount and privacy, and a test alert shows them at work", async () => {
  const { alertFeed } = await tipFeed();
  const now = Date.parse("2026-12-15T12:00:00Z");
  const sales = [sale("sale_1", 2), sale("sale_2", 10, "EUR", { itemName: "Coffee <b>x</b>" })];
  const tips = [
    { id: "tip_1", sellerId: "user_1", saleId: "sale_1", name: "Small Tipper", message: "hi", hidden: false, createdAt: new Date(now - 60_000) },
    { id: "tip_2", sellerId: "user_1", saleId: "sale_2", name: "Big Tipper", message: "hello", hidden: false, createdAt: new Date(now - 30_000) },
  ];
  const overlay = { alerts: { minAmount: 5, template: "{name} bought {product}" }, privacy: { names: "first", hideAmounts: true } };
  const db = streamDb({ tips, sales, overlay, testAlertAt: new Date(now - 10_000) });
  const feed = plain(await alertFeed(db, ALERT_TOKEN, now));
  assert.deepEqual(feed.tips.map((tip) => tip.name), ["quickpay", "Big"]);
  assert.equal(feed.tips[1].amount, null);
  assert.equal(feed.tips[1].product, "Coffee <b>x</b>", "text is sent as data; the page writes it with textContent");
  assert.equal(feed.tips[0].test, true);
  assert.equal(feed.tips[0].amount, null, "the test alert follows the privacy settings too");
  assert.equal(feed.look.template, "{name} bought {product}");
  assert.equal("minAmount" in feed.look, false);
});

test("top supporters add up amounts by the name on screen only, per currency", async () => {
  const { topSupporters } = await settingsLib();
  const privacy = { names: "full", hideAmounts: false, hideMessages: false, blockedWords: [] };
  const tips = [
    { name: "Alex", amount: 10, currency: "EUR" },
    { name: "alex", amount: 15, currency: "EUR" },
    { name: "ALEX ", amount: 5, currency: "PLN" },
    { name: "Mia", amount: 20, currency: "EUR" },
    { name: null, amount: 4, currency: "EUR" },
    { name: "", amount: 4, currency: "EUR" },
  ];
  assert.deepEqual(plain(topSupporters(tips, privacy, 3)), [
    { name: "Alex", amount: 25, currency: "EUR" },
    { name: "Mia", amount: 20, currency: "EUR" },
    { name: null, amount: 8, currency: "EUR" },
  ]);
  const first = topSupporters([{ name: "Jan Kowalski", amount: 5, currency: "EUR" }, { name: "Jan Nowak", amount: 6, currency: "EUR" }], { ...privacy, names: "first" }, 5);
  assert.deepEqual(plain(first), [{ name: "Jan", amount: 11, currency: "EUR" }], "two supporters with the same shown name are one row");
  const anonymous = topSupporters(tips, { ...privacy, names: "anonymous" }, 5);
  assert.equal(anonymous.length, 2, "anonymous for all leaves one row per currency");
  assert.deepEqual(plain(topSupporters(tips, { ...privacy, hideAmounts: true }, 1)), [{ name: "Alex", amount: null, currency: null }], "hidden amounts still rank but are not sent");
});

test("the supporters feed lists the latest or this month's top supporters, count included", async () => {
  const { supportersFeed } = await tipFeed();
  const now = Date.parse("2026-12-15T12:00:00Z");
  const sales = [sale("s1", 5), sale("s2", 30), sale("s3", 7), sale("s4", 100, "EUR", { refundedAt: new Date(now) }), sale("s5", 50)];
  const tips = [
    { id: "t1", sellerId: "user_1", saleId: "s1", name: "Ola", hidden: false, createdAt: new Date("2026-12-01T00:00:00Z") },
    { id: "t2", sellerId: "user_1", saleId: "s2", name: "Ben", hidden: false, createdAt: new Date("2026-12-10T00:00:00Z") },
    { id: "t3", sellerId: "user_1", saleId: "s3", name: "ola", hidden: false, createdAt: new Date("2026-12-14T00:00:00Z") },
    { id: "t4", sellerId: "user_1", saleId: "s4", name: "Refunded", hidden: false, createdAt: new Date("2026-12-14T00:00:00Z") },
    { id: "t5", sellerId: "user_1", saleId: "s5", name: "Last month", hidden: false, createdAt: new Date("2026-11-30T23:59:59Z") },
  ];
  const recent = plain(await supportersFeed(streamDb({ tips, sales, overlay: { supporters: { mode: "recent", count: 3 } } }), LIST_TOKEN, now));
  assert.deepEqual(recent.supporters.map((row) => row.name), ["ola", "Ben", "Ola"]);
  assert.equal(recent.look.mode, "recent");
  const top = plain(await supportersFeed(streamDb({ tips, sales, overlay: { supporters: { mode: "top", count: 5 } } }), LIST_TOKEN, now));
  assert.deepEqual(top.supporters, [
    { name: "Ben", amount: 30, currency: "EUR" },
    { name: "ola", amount: 12, currency: "EUR" },
  ], "the row shows the newest spelling of the name");
  const tested = plain(await supportersFeed(streamDb({ tips, sales, supportersTestAt: new Date(now - 5000) }), LIST_TOKEN, now));
  assert.equal(tested.supporters[0].test, true);
  assert.equal(tested.supporters.length, 5, "the test entry stays inside the count");
  assert.equal(await supportersFeed(streamDb(), ALERT_TOKEN, now), null, "the alert link does not open the supporters feed");
  assert.equal(await supportersFeed(streamDb(), "short", now), null);
});

test("a monthly goal starts again on the 1st in its time zone, UTC when none is set", async () => {
  const { monthWindow, goalSalesWhere, goalProgress, parseGoalInput } = await goalProgressLib();
  const utc = monthWindow(Date.parse("2026-12-31T23:59:59.999Z"));
  assert.deepEqual([utc.start.toISOString(), utc.end.toISOString()], ["2026-12-01T00:00:00.000Z", "2027-01-01T00:00:00.000Z"]);
  const next = monthWindow(Date.parse("2027-01-01T00:00:00.000Z"));
  assert.equal(next.start.toISOString(), "2027-01-01T00:00:00.000Z", "the reset is exactly at midnight");

  // Warsaw is UTC+1 in winter and UTC+2 in summer: 23:30 UTC on 31 December is already January there.
  const warsaw = monthWindow(Date.parse("2026-12-31T23:30:00Z"), "Europe/Warsaw");
  assert.deepEqual([warsaw.start.toISOString(), warsaw.end.toISOString()], ["2026-12-31T23:00:00.000Z", "2027-01-31T23:00:00.000Z"]);
  const spring = monthWindow(Date.parse("2027-03-15T12:00:00Z"), "Europe/Warsaw");
  assert.deepEqual([spring.start.toISOString(), spring.end.toISOString()], ["2027-02-28T23:00:00.000Z", "2027-03-31T22:00:00.000Z"], "the month that changes clocks ends on summer time");
  const october = monthWindow(Date.parse("2027-10-31T22:30:00Z"), "Europe/Warsaw");
  assert.equal(october.end.toISOString(), "2027-10-31T23:00:00.000Z");
  const newYork = monthWindow(Date.parse("2027-01-01T03:00:00Z"), "America/New_York");
  assert.equal(newYork.start.toISOString(), "2026-12-01T05:00:00.000Z", "still December in New York");
  assert.equal(monthWindow(Date.parse("2027-01-01T03:00:00Z"), "Not/AZone").start.toISOString(), "2027-01-01T00:00:00.000Z");

  const goal = { ownerId: "user_1", currency: "EUR", targetAmount: 100, startsAt: "2026-11-20T00:00:00Z", deadline: null, buttonIds: ["btn_1"], guildProductIds: [], period: "month", timezone: null };
  const now = Date.parse("2026-12-15T12:00:00Z");
  const where = goalSalesWhere(goal, now);
  assert.equal(where.createdAt.gte.toISOString(), "2026-12-01T00:00:00.000Z", "last month's sales do not count");
  assert.equal(where.createdAt.lt.toISOString(), "2027-01-01T00:00:00.000Z");
  const fresh = goalSalesWhere({ ...goal, startsAt: "2026-12-10T00:00:00Z" }, now);
  assert.equal(fresh.createdAt.gte.toISOString(), "2026-12-10T00:00:00.000Z", "a goal made mid-month counts from its start");
  const once = goalSalesWhere({ ...goal, period: null }, now);
  assert.equal(once.createdAt.lt, undefined);
  const progress = goalProgress(goal, { amount: 40 }, now);
  assert.deepEqual([progress.period, progress.resetsAt, progress.raised], ["month", "2027-01-01T00:00:00.000Z", 40]);

  const owned = { buttons: [{ id: "btn_1", currency: "EUR" }], guildProducts: [] };
  const body = { title: "Server", targetAmount: "50", currency: "EUR", buttonIds: ["btn_1"] };
  assert.deepEqual(plain(parseGoalInput({ ...body, period: "month", timezone: "Europe/Warsaw" }, owned).data).period, "month");
  assert.equal(parseGoalInput({ ...body, period: "week" }, owned).error, "Pick whether the goal repeats every month");
  assert.equal(parseGoalInput({ ...body, timezone: "Mars/Olympus" }, owned).error, "Pick a valid time zone");
  assert.equal(parseGoalInput({ ...body, look: { label: "<b>x</b> see evil.com" } }, owned).error, "Links are not allowed in the goal label");
  assert.equal(parseGoalInput({ ...body, look: { accent: "blue" } }, owned).error, "Colors must be hex values like #b66dff");
  assert.deepEqual(plain(parseGoalInput({ ...body, look: { label: " Rent ", accent: "#FF0000" } }, owned).data.look), { label: "Rent", accent: "#ff0000", background: null, text: null });
  assert.equal(parseGoalInput({ ...body, look: { label: "", accent: "" } }, owned).data.look, null);
});

async function settingsRoute(db, user = "user_1") {
  const tips = await loadModule("src/lib/tips.js", { "@/lib/prisma": { prisma: db } }, globals);
  const plan = await loadModule("src/lib/overlay-plan.js", {}, globals);
  return loadModule(
    "src/app/api/tips/settings/route.js",
    {
      "@/lib/session": { getSession: async () => (user ? { user: { id: user } } : null) },
      "@/lib/prisma": { prisma: db },
      "@/lib/api": api,
      "@/lib/rate-limit": { rateLimit: async () => ({ ok: true }) },
      "@/lib/tips": tips,
      "@/lib/overlay-plan": plan,
    },
    { ...globals, process: { env: {} } }
  );
}

const patch = (route, overlay) => route.PATCH(new Request("https://quickpay.test/api/tips/settings", { method: "PATCH", body: JSON.stringify({ overlay }) }));

test("the custom look is Pro on save; privacy, duration, preset accents and the supporters list are on every plan", async () => {
  const db = streamDb({ owner: BASIC });
  const route = await settingsRoute(db);
  const free = await patch(route, { alerts: { duration: 12, minAmount: 3 }, colors: { accent: "#2dd4a7" }, privacy: { names: "anonymous", hideAmounts: true }, supporters: { mode: "top", count: 8, ticker: true } });
  assert.equal(free.status, 200);
  const saved = (await free.json()).settings.overlay;
  assert.deepEqual([saved.alerts.duration, saved.colors.accent, saved.privacy.names, saved.supporters.count], [12, "#2dd4a7", "anonymous", 8]);

  for (const pro of [{ alerts: { position: "top" } }, { alerts: { template: "{name}!" } }, { alerts: { sound: true } }, { colors: { accent: "#123456" } }, { colors: { background: "#000000" } }]) {
    const refused = await patch(route, pro);
    assert.equal(refused.status, 403, JSON.stringify(pro));
    const body = await refused.json();
    assert.equal(body.code, "plan_feature");
    assert.match(body.message, /Custom overlay looks come with the .+ plan/);
  }
  assert.equal(db.tables?.tipSettings?.[0]?.overlay?.alerts?.position ?? "center", "center", "nothing Pro was stored");

  const proDb = streamDb({ owner: PRO });
  const proRoute = await settingsRoute(proDb);
  const look = await patch(proRoute, { alerts: { position: "top", template: "{name} tipped {amount}", sound: true, soundName: "bell" }, colors: { accent: "#123456" } });
  assert.equal(look.status, 200);
  assert.equal((await look.json()).settings.overlay.alerts.template, "{name} tipped {amount}");
  const bad = await patch(proRoute, { alerts: { template: "<script>{email}</script>" } });
  assert.equal(bad.status, 400);
});

test("after a downgrade the stored look is kept and can be saved again, but the feeds send the default look", async () => {
  const { alertFeed, supportersFeed } = await tipFeed();
  const stored = { alerts: { position: "bottom-right", template: "{name}!", sound: true, soundName: "pop", volume: 30, duration: 10 }, colors: { accent: "#123456", text: "#eeeeee" }, privacy: { names: "first" } };
  const db = streamDb({ owner: BASIC, overlay: stored });
  const route = await settingsRoute(db);

  const now = Date.now();
  const feed = plain(await alertFeed(db, ALERT_TOKEN, now));
  assert.deepEqual(
    [feed.look.position, feed.look.template, feed.look.sound, feed.look.accent, feed.look.text, feed.look.duration],
    ["center", "", false, "#b66dff", "#ffffff", 10],
    "default look, but the free duration stays"
  );
  const list = plain(await supportersFeed(db, LIST_TOKEN, now));
  assert.equal(list.look.accent, "#b66dff");

  const unchanged = await patch(route, { ...stored, privacy: { names: "anonymous" } });
  assert.equal(unchanged.status, 200, "a downgraded seller can still change privacy with the old look in the request");
  const kept = (await unchanged.json()).settings.overlay;
  assert.deepEqual([kept.alerts.template, kept.colors.accent, kept.privacy.names], ["{name}!", "#123456", "anonymous"], "the Pro look stays stored");
  assert.equal((await patch(route, { alerts: { template: "{name} again" } })).status, 403, "but cannot set a new one");
  assert.equal((await patch(route, { alerts: { template: "" }, colors: { accent: "#b66dff" } })).status, 200, "and can reset to the default");

  const upgraded = streamDb({ owner: PRO, overlay: stored });
  const back = plain(await alertFeed(upgraded, ALERT_TOKEN, now));
  assert.deepEqual([back.look.position, back.look.template, back.look.accent], ["bottom-right", "{name}!", "#123456"], "everything comes back on upgrade");
});

test("a seller who never saved settings keeps the accent and duration written in their old link", async () => {
  const { alertFeed } = await tipFeed();
  const feed = plain(await alertFeed(streamDb({ overlay: null }), ALERT_TOKEN, Date.now()));
  assert.equal(feed.look, null);
});

test("test events and link rotation work for the supporters list too", async () => {
  const db = streamDb({ owner: BASIC });
  const route = await settingsRoute(db);
  const send = (body) => route.POST(new Request("https://quickpay.test/api/tips/settings", { method: "POST", body: JSON.stringify(body) }));
  const before = (await db.tipSettings.findUnique({ where: { userId: "user_1" } })).supportersToken;
  const rotated = await (await send({ action: "regenerate", overlay: "supporters" })).json();
  assert.notEqual(rotated.settings.supportersToken, before);
  assert.equal(rotated.settings.alertToken, ALERT_TOKEN, "the alert link is untouched");
  assert.match(rotated.settings.supportersToken, /^[A-Za-z0-9_-]{32}$/);
  const tested = await (await send({ action: "test", overlay: "supporters" })).json();
  assert.ok(tested.testAt);
  const row = await db.tipSettings.findUnique({ where: { userId: "user_1" } });
  assert.ok(row.supportersTestAt);
  assert.equal(row.testAlertAt, null);
});

test("settings made before the supporters list get its link once, and it does not change after", async () => {
  const db = withTables(memoryPrisma({ tipSettings: [{ userId: "user_1", alertToken: ALERT_TOKEN, supportersToken: null }] }));
  const tips = await loadModule("src/lib/tips.js", { "@/lib/prisma": { prisma: db } }, globals);
  const [a, b] = await Promise.all([tips.tipSettingsFor("user_1", db), tips.tipSettingsFor("user_1", db)]);
  assert.match(a.supportersToken, /^[A-Za-z0-9_-]{32}$/);
  assert.equal(a.supportersToken, b.supportersToken);
  assert.equal((await tips.tipSettingsFor("user_1", db)).supportersToken, a.supportersToken);
});

test("goal looks are Pro on save, kept after a downgrade, and shown only while the plan allows them", async () => {
  const overlayPlan = await loadModule("src/lib/overlay-plan.js", {}, globals);
  const look = { label: "Rent", accent: "#ff0000", background: null, text: null };
  assert.equal(overlayPlan.goalLookRefusal(BASIC, null, look), null, "clearing is always allowed");
  assert.equal(overlayPlan.goalLookRefusal(BASIC, look, look), null, "the stored look can be saved again unchanged");
  assert.equal(overlayPlan.goalLookRefusal(BASIC, { ...look, label: "New" }, look).code, "plan_feature");
  assert.equal(overlayPlan.goalLookRefusal(PRO, { ...look, label: "New" }, look), null);

  let owner = { deletedAt: null, ...BASIC };
  const goal = { id: "goal_0123456789abcdef", ownerId: "user_1", title: "Mic", overlayToken: "StreamGoalToken00000000000000000", look };
  const prisma = { goal: { findUnique: async () => goal }, user: { findUnique: async () => owner } };
  const goals = await loadModule("src/lib/goals.js", { "@/lib/prisma": { prisma } }, globals);
  const progress = { raised: 1, target: 2, currency: "EUR", percent: 50, reached: false, ended: false, supporters: 1, deadline: null, period: null, resetsAt: null };
  const downgraded = goals.publicGoal(await goals.goalByOverlayToken(goal.overlayToken), progress);
  assert.deepEqual([downgraded.label, downgraded.colors], [null, null]);
  owner = { deletedAt: null, ...PRO };
  const shown = goals.publicGoal(await goals.goalByOverlayToken(goal.overlayToken), progress);
  assert.deepEqual(plain([shown.label, shown.colors]), ["Rent", { accent: "#ff0000", background: null, text: null }]);
});

test("overlay pages allow only their own script, keep the CDN in front of every feed and never write supporter text as HTML", async () => {
  const pages = await loadModule("src/lib/overlay-pages.js", {}, globals);
  const options = pages.overlayOptions(new URLSearchParams("lang=pl"));
  for (const [kind, html] of [
    ["alerts", pages.alertOverlayPage({ token: ALERT_TOKEN, options })],
    ["goal", pages.goalOverlayPage({ token: ALERT_TOKEN, options })],
    ["supporters", pages.supportersOverlayPage({ token: LIST_TOKEN, options })],
  ]) {
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]);
    assert.equal(scripts.length, 1, `${kind} runs one script`);
    const hash = `'sha256-${createHash("sha256").update(scripts[0], "utf8").digest("base64")}'`;
    const csp = pages.overlayHeaders(kind)["Content-Security-Policy"];
    assert.ok(csp.includes(`script-src ${hash}`), `${kind} policy names its script`);
    assert.match(csp, /default-src 'none'/);
    assert.match(csp, /frame-ancestors 'self'/);
    assert.match(csp, /media-src 'none'/);
    assert.ok(!/innerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/.test(scripts[0]), `${kind} never writes HTML`);
    assert.match(html, /<script type="application\/json" id="qp-config">/);
    assert.ok(!/https?:\/\/(?!quickpay)/.test(scripts[0].replace(/https?:\/\/www\.w3\.org[^"']*/g, "")), `${kind} loads nothing remote`);
  }
  const hostile = pages.supportersOverlayPage({ token: LIST_TOKEN, options: { ...options, currency: "</script><script>alert(1)</script>" } });
  assert.equal([...hostile.matchAll(/<script>/g)].length, 1, "config values cannot open a script");
  assert.match(pages.alertOverlayPage({ token: ALERT_TOKEN, options }), /prefers-reduced-motion/);
  assert.match(pages.supportersOverlayPage({ token: LIST_TOKEN, options }), /@media \(prefers-reduced-motion:reduce\)\{.*\.ticker \.rows\{animation:none/);

  const feed = await tipFeed();
  const route = await loadModule("src/app/api/overlay/supporters/[token]/route.js", {
    "@/lib/prisma": { prisma: streamDb() },
    "@/lib/tip-feed": feed,
    "@/lib/overlay-pages": pages,
  }, globals);
  const params = (token) => ({ params: Promise.resolve({ token }) });
  const missing = await route.GET(new Request("https://quickpay.test/x"), params("NotTheRightToken000000000000000Z"));
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get("cdn-cache-control"), "public, max-age=30");
  const ok = await route.GET(new Request("https://quickpay.test/x"), params(LIST_TOKEN));
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("cdn-cache-control"), "public, max-age=8");
  assert.equal(ok.headers.get("cache-control"), "public, max-age=0, must-revalidate");

  const page = await loadModule("src/app/overlay/supporters/[token]/route.js", { "@/lib/tip-feed": feed, "@/lib/overlay-pages": pages }, globals);
  const response = await page.GET({ nextUrl: new URL("https://quickpay.test/overlay/supporters/x?lang=de") }, params(LIST_TOKEN));
  assert.equal(response.headers.get("content-security-policy"), pages.OVERLAY_CSP.supporters);
  assert.equal(response.headers.get("cdn-cache-control"), "public, max-age=300");
});

test("alert sounds are synthesized from built-in notes, and the page's copy of the synth runs on its own", async () => {
  const { SOUNDS, playSound } = await loadModule("src/lib/overlay-sound.js", {}, globals);
  const { OVERLAY_SOUNDS } = await settingsLib();
  assert.deepEqual(Object.keys(SOUNDS).sort(), [...OVERLAY_SOUNDS].sort());
  const fake = () => {
    const made = [];
    const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} });
    return {
      made,
      currentTime: 1,
      destination: {},
      createGain: () => ({ gain: param(), connect() {} }),
      createOscillator: () => {
        const node = { type: null, frequency: param(), connect() {}, start(at) { node.at = at; }, stop() {} };
        made.push(node);
        return node;
      },
    };
  };
  const context = fake();
  assert.equal(playSound(context, SOUNDS.bell, 50), 3);
  assert.deepEqual(context.made.map((node) => node.type), ["sine", "sine", "sine"]);
  assert.equal(playSound(fake(), SOUNDS.chime, 0), 0, "volume 0 plays nothing");

  // The overlay page embeds the function's source; it must work with nothing around it.
  const isolated = vm.runInNewContext(`(${playSound.toString()})`, { Math, Number });
  const other = fake();
  assert.equal(isolated(other, SOUNDS.coin, 80), 2);
});

test("the goal routes refuse a new custom look without Pro but keep and accept the stored one", async () => {
  const look = { label: "Rent", accent: "#ff0000", background: null, text: null };
  const { prisma } = memoryPrisma(
    {
      user: [{ id: "user_1", deletedAt: null, deletionRequestedAt: null, ...BASIC }],
      website: [{ id: "web_1", ownerId: "user_1", name: "Site", domain: "site.test" }],
      checkoutButton: [{ id: "btn_1", websiteId: "web_1", name: "Tip", price: 5, currency: "EUR", tipSettings: null, createdAt: new Date() }],
      guildProduct: [],
      sale: [],
      goal: [
        {
          id: "goal_0123456789abcdef",
          ownerId: "user_1",
          title: "Mic",
          targetAmount: 100,
          currency: "EUR",
          deadline: null,
          startsAt: new Date("2026-12-01T00:00:00Z"),
          buttonIds: ["btn_1"],
          guildProductIds: [],
          overlayToken: "StreamGoalToken00000000000000000",
          period: null,
          timezone: null,
          look,
          createdAt: new Date(),
        },
      ],
    },
    { checkoutButton: { website: ["website", "websiteId"] }, guildProduct: { guild: ["guild", "guildId"] } }
  );
  prisma.sale.aggregate = async () => ({ _sum: { amount: 0, refundedAmount: 0 }, _count: { _all: 0 } });
  const deps = { "@/lib/prisma": { prisma } };
  const goals = await loadModule("src/lib/goals.js", deps, globals);
  const route = await loadModule(
    "src/app/api/goals/[id]/route.js",
    {
      ...deps,
      "@/lib/session": { getSession: async () => ({ user: { id: "user_1" } }) },
      "@/lib/api": api,
      "@/lib/goals": goals,
      "@/lib/tips": await loadModule("src/lib/tips.js", deps, globals),
      "@/lib/goal-view": await loadModule("src/lib/goal-view.js", {}, globals),
      "@/lib/overlay-plan": await loadModule("src/lib/overlay-plan.js", {}, globals),
    },
    globals
  );
  const send = (body) =>
    route.PATCH(new Request("https://quickpay.test/api/goals/goal_0123456789abcdef", { method: "PATCH", body: JSON.stringify(body) }), {
      params: Promise.resolve({ id: "goal_0123456789abcdef" }),
    });

  const monthly = await send({ title: "Mic", period: "month", timezone: "Europe/Warsaw", look });
  assert.equal(monthly.status, 200, "a monthly repeat is on every plan, and the stored look may be sent back unchanged");
  const body = await monthly.json();
  assert.deepEqual([body.goal.period, body.goal.timezone, body.goal.progress.period], ["month", "Europe/Warsaw", "month"]);
  assert.deepEqual(plain(body.goal.look), look, "the stored look is kept");

  const refused = await send({ look: { ...look, accent: "#00ff00" } });
  assert.equal(refused.status, 403);
  assert.equal((await refused.json()).code, "plan_feature");
  assert.equal((await send({ look: null })).status, 200, "clearing the look is allowed");
});
