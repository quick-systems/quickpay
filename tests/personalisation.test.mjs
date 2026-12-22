import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { test } from "node:test";

import { checkoutThemeModule, loadModule, workspaceFromSession } from "./helpers.mjs";
import { toCommonJs } from "../scripts/sync-bot-theme.mjs";

const plain = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
const same = (actual, expected, message) => assert.deepEqual(plain(actual), plain(expected), message);
const ct = await checkoutThemeModule();
const store = await loadModule("src/lib/theme-store.js", { "node:crypto": { randomBytes: (n) => Buffer.alloc(n, 7) } });
const history = await loadModule("src/lib/editor-history.js", {}, { JSON });
const bot = await loadModule("src/lib/bot-theme.js", {}, { URL, JSON, Math });

const OWNER = "user_owner";
const OTHER = "user_other";

test("checkout themes accept only safe values and keep unknown or hostile input out", () => {
  const { theme, errors } = ct.sanitizeCheckoutTheme({
    preset: "paper",
    colors: { background: "#FFFFFF", text: "red;}body{display:none", button: "url(javascript:alert(1))", surface: "#12345" },
    appearance: { shadow: "huge", radius: 99, buttonRadius: 999, borderWidth: 3, font: "comic", spacing: "roomy" },
    branding: { shopName: "<b>Blockhaven</b>\u0000", tagline: "x".repeat(121), logoUrl: "http://evil.test/logo.png", footer: "Thanks!" },
    layout: { summary: "sideways", headerAlign: "center" },
    amount: 1,
    currency: "USD",
    stripeAccount: "acct_attacker",
  });
  const paths = errors.map((error) => error.path).sort();
  same(paths, ["appearance.borderWidth", "appearance.font", "appearance.radius", "appearance.shadow", "branding.logoUrl", "branding.tagline", "colors.button", "colors.surface", "colors.text", "layout.summary"].sort());
  assert.equal(theme.colors.background, "#ffffff");
  assert.equal(theme.colors.text, ct.checkoutPreset("paper").theme.colors.text);
  assert.equal(theme.appearance.buttonRadius, 999);
  assert.equal(theme.appearance.spacing, "roomy");
  assert.equal(theme.branding.shopName, "b Blockhaven /b");
  assert.equal(theme.branding.footer, "Thanks!");
  assert.equal(theme.layout.headerAlign, "center");
  for (const key of ["amount", "currency", "stripeAccount"]) assert.equal(key in theme, false);
  assert.equal(ct.safeImageUrl("https://user:pw@x.test/a.png"), null);
  assert.equal(ct.safeImageUrl("https://cdn.test/a.png"), "https://cdn.test/a.png");
  assert.equal(ct.safeImageUrl(""), "");
});

test("checkout presets are complete, valid and differ in more than one color", () => {
  assert.ok(ct.CHECKOUT_PRESETS.length >= 5);
  const ids = new Set();
  for (const preset of ct.CHECKOUT_PRESETS) {
    ids.add(preset.id);
    same(ct.sanitizeCheckoutTheme({ ...preset.theme, preset: preset.id }).errors, [], preset.id);
    same(Object.keys(preset.theme.colors).sort(), [...ct.CHECKOUT_COLOR_KEYS].sort());
  }
  assert.equal(ids.size, ct.CHECKOUT_PRESETS.length);
  const shapes = new Set(ct.CHECKOUT_PRESETS.map((preset) => JSON.stringify([preset.theme.appearance, preset.theme.layout])));
  assert.equal(shapes.size, ct.CHECKOUT_PRESETS.length);
});

test("public theme, Stripe branding and contrast warnings come from the stored theme only", () => {
  const stored = ct.sanitizeCheckoutTheme({ preset: "terminal", branding: { shopName: "Shop" } }).theme;
  const pub = ct.publicCheckoutTheme(stored);
  assert.equal(pub.colors.buttonText, "#111111");
  assert.match(pub.appearance.fontStack, /Ubuntu Mono/);
  assert.equal(pub.branding.shopName, "Shop");
  same(plain(ct.stripeBranding(stored)), { background_color: "#050806", button_color: "#39ff88", border_style: "rectangular", font_family: "ubuntu_mono" });
  assert.equal(ct.publicCheckoutTheme(null), null);
  assert.equal(ct.stripeBranding("junk"), null);
  const low = ct.sanitizeCheckoutTheme({ colors: { text: "#222222", background: "#111111" } }).theme;
  assert.ok(ct.checkoutWarnings(low).some((warning) => warning.path === "colors.text"));
  same(ct.checkoutWarnings(ct.DEFAULT_CHECKOUT_THEME), []);
});

test("theme actions: draft, publish, discard and variants with limits", () => {
  const current = { draft: null, published: null, variants: [] };
  const opts = (extra = {}) => ({ current: { ...current, ...extra }, sanitize: ct.sanitizeCheckoutTheme, sanitizeVariants: ct.sanitizeVariants, maxVariants: 2, now: new Date("2026-12-06T10:00:00Z") });
  assert.equal(store.planThemeAction({ action: "nope" }, opts()).status, 400);
  assert.equal(store.planThemeAction({ action: "publish" }, opts()).status, 409);
  const bad = store.planThemeAction({ action: "save_draft", theme: { colors: { text: "nope" } } }, opts());
  assert.equal(bad.status, 422);
  assert.equal(bad.errors[0].path, "colors.text");
  const draft = store.planThemeAction({ action: "save_draft", theme: { preset: "candy" } }, opts());
  assert.equal(draft.data.draft.preset, "candy");
  assert.equal("published" in draft.data, false);
  const pub = store.planThemeAction({ action: "publish" }, opts({ draft: draft.data.draft }));
  assert.equal(pub.data.published.preset, "candy");
  assert.equal(pub.data.publishedAt.toISOString(), "2026-12-06T10:00:00.000Z");
  assert.equal(store.planThemeAction({ action: "discard_draft" }, opts()).data.draft, null);
  const one = store.planThemeAction({ action: "save_variant", name: " Night <b> ", theme: { preset: "slate" } }, opts());
  assert.equal(one.data.variants[0].name, "Night b");
  assert.match(one.data.variants[0].id, /^v_[0-9a-f]{16}$/);
  const full = [{ id: "v_aaaaaaaa", name: "a", theme: ct.DEFAULT_CHECKOUT_THEME }, { id: "v_bbbbbbbb", name: "b", theme: ct.DEFAULT_CHECKOUT_THEME }];
  assert.equal(store.planThemeAction({ action: "save_variant", name: "c", theme: {} }, opts({ variants: full })).status, 409);
  assert.equal(store.planThemeAction({ action: "save_variant", name: "  ", theme: {} }, opts()).status, 400);
  assert.equal(store.planThemeAction({ action: "delete_variant", id: "v_aaaaaaaa" }, opts({ variants: full })).data.variants.length, 1);
  assert.equal(store.planThemeAction({ action: "delete_variant", id: "v_zzzzzzzz" }, opts({ variants: full })).status, 404);
});

test("editor history: undo, redo, coalesced drags, replace and unsaved state", () => {
  let h = history.createHistory({ colors: { a: "#000000" }, n: 1 });
  assert.equal(history.isDirty(h), false);
  h = history.editHistory(h, "colors.a", "#111111", 1000);
  h = history.editHistory(h, "colors.a", "#222222", 1200);
  assert.equal(h.past.length, 1);
  h = history.editHistory(h, "colors.a", "#333333", 5000);
  assert.equal(h.past.length, 2);
  assert.equal(history.isDirty(h), true);
  h = history.undoHistory(h);
  assert.equal(h.present.colors.a, "#222222");
  h = history.redoHistory(h);
  assert.equal(h.present.colors.a, "#333333");
  h = history.undoHistory(history.undoHistory(h));
  assert.equal(h.present.colors.a, "#000000");
  assert.equal(history.isDirty(h), false);
  h = history.replaceHistory(h, { colors: { a: "#ffffff" }, n: 2 });
  assert.equal(h.future.length, 0);
  h = history.markSaved(h);
  assert.equal(history.isDirty(h), false);
  for (let i = 0; i < 150; i++) h = history.editHistory(h, `k${i}`, i, i * 10_000);
  assert.equal(h.past.length, history.HISTORY_LIMIT);
});

function websiteDb() {
  const rows = [
    { id: "web_mine", ownerId: OWNER, domain: "mine.example", checkoutTheme: null, checkoutThemeDraft: null, checkoutThemeVariants: null, checkoutThemePublishedAt: null },
    { id: "web_theirs", ownerId: OTHER, domain: "theirs.example", checkoutTheme: { preset: "candy" }, checkoutThemeDraft: null, checkoutThemeVariants: null, checkoutThemePublishedAt: null },
  ];
  const pick = (row) => ({ id: row.id, domain: row.domain, checkoutTheme: row.checkoutTheme, checkoutThemeDraft: row.checkoutThemeDraft, checkoutThemeVariants: row.checkoutThemeVariants, checkoutThemePublishedAt: row.checkoutThemePublishedAt });
  return {
    rows,
    prisma: {
      website: {
        findFirst: async ({ where }) => {
          const row = rows.find((item) => item.id === where.id && item.ownerId === where.ownerId);
          return row ? pick(row) : null;
        },
        update: async ({ where, data }) => {
          const row = rows.find((item) => item.id === where.id);
          Object.assign(row, JSON.parse(JSON.stringify(data)));
          return pick(row);
        },
      },
    },
  };
}

async function themeRoute(user = OWNER) {
  const db = websiteDb();
  const session = { current: user ? { user: { id: user } } : null };
  const route = await loadModule("src/app/api/websites/[id]/checkout-theme/route.js", {
    "@/lib/session": { getSession: async () => session.current },
    "@/lib/workspace": workspaceFromSession({ getSession: async () => session.current }),
    "@/lib/prisma": { prisma: db.prisma },
    "@/lib/api": { ok: (data) => Response.json({ error: false, ...data }), fail: (message, status = 400) => Response.json({ error: true, message }, { status }) },
    "@/lib/rate-limit": { currentCount: async () => 0, statusClientAllowed: async () => ({ ok: true }), statusSiteAllowed: async () => ({ ok: true }), rateLimit: async () => ({ ok: true }), tooManyRequests: () => Response.json({}, { status: 429 }) },
    "@/lib/theme-store": store,
    "@/lib/checkout-theme": ct,
  }, { JSON, Number });
  const params = (id) => ({ params: Promise.resolve({ id }) });
  const post = (id, body, headers = {}) => route.POST(new Request("https://quickpay.example/x", { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) }), params(id));
  return { db, session, route, params, post };
}

test("the popup editor API saves, publishes and isolates websites by owner", async () => {
  const t = await themeRoute();
  const view = await (await t.route.GET(new Request("https://quickpay.example/x"), t.params("web_mine"))).json();
  assert.equal(view.published, null);
  assert.ok(view.presets.length >= 5);
  assert.equal((await t.route.GET(new Request("https://quickpay.example/x"), t.params("web_theirs"))).status, 404);
  assert.equal((await t.post("web_theirs", { action: "save_draft", theme: {} })).status, 404);
  assert.equal(t.db.rows[1].checkoutThemeDraft, null);

  const saved = await (await t.post("web_mine", { action: "save_draft", theme: { preset: "slate", branding: { shopName: "Mine" } } })).json();
  assert.equal(saved.draft.branding.shopName, "Mine");
  assert.equal(t.db.rows[0].checkoutTheme, null);
  const bad = await t.post("web_mine", { action: "save_draft", theme: { colors: { text: "expression(alert(1))" } } });
  assert.equal(bad.status, 422);
  assert.equal(t.db.rows[0].checkoutThemeDraft.branding.shopName, "Mine");
  const published = await (await t.post("web_mine", { action: "publish" })).json();
  assert.equal(published.published.preset, "slate");
  assert.ok(t.db.rows[0].checkoutThemePublishedAt);
  assert.equal((await t.post("web_mine", "{nope")).status, 400);
  assert.equal((await t.post("web_mine", { action: "save_draft" }, { "content-length": String(200 * 1024) })).status, 413);

  t.session.current = null;
  assert.equal((await t.post("web_mine", { action: "publish" })).status, 401);
  t.session.current = { user: { id: OTHER } };
  assert.equal((await t.post("web_mine", { action: "publish", theme: { preset: "candy" } })).status, 404);
  assert.equal(t.db.rows[0].checkoutTheme.preset, "slate");
});

async function checkoutSession(theme, stripeBehaviour = {}, identity = {}, owner = {}) {
  const created = [];
  const route = await loadModule("src/app/api/checkout-session/route.js", {
    "@/lib/guilds": { chargesEnabled: async () => true },
    "@/lib/prisma": {
      prisma: {
        checkoutButton: {
          findFirst: async () => ({
            id: "btn_1",
            name: "VIP",
            price: 12.5,
            currency: "EUR",
            redirectUrl: null,
            website: { domainVerifiedAt: new Date(0), domain: "https://shop.example", redirectUrl: null, checkoutTheme: theme, ...identity, owner: { stripeAccountId: "acct_seller", accountType: "BASIC", feePercentOverride: null, deletedAt: null, ...owner } },
          }),
        },
      },
    },
    "@/lib/stripe": {
      getStripe: () => ({
        checkout: {
          sessions: {
            create: async (params, options) => {
              created.push({ params: JSON.parse(JSON.stringify(params)), options });
              if (stripeBehaviour.refuseBranding && params.branding_settings) {
                throw Object.assign(new Error("Received unknown parameter: branding_settings"), { type: "StripeInvalidRequestError", param: "branding_settings" });
              }
              if (stripeBehaviour.refuseLogo && params.branding_settings?.logo) {
                throw Object.assign(new Error("Invalid image"), { type: "StripeInvalidRequestError", param: "branding_settings[logo][url]" });
              }
              if (stripeBehaviour.fail) throw Object.assign(new Error("boom"), { type: "StripeAPIError" });
              return { client_secret: "cs_secret" };
            },
          },
        },
      }),
      isStripeConfigured: () => true,
      platformApplicationId: () => "ca_platform",
    },
    "@/lib/fees": { feePercentForUser: () => 5, applicationFee: (amount) => Math.round(amount * 0.05) },
    "@/lib/rate-limit": { currentCount: async () => 0, statusClientAllowed: async () => ({ ok: true }), statusSiteAllowed: async () => ({ ok: true }), rateLimit: async () => ({ ok: true, count: 1 }), clientIp: () => "1.1.1.1", networkKey: (ip) => ip, tooManyRequests: () => Response.json({}, { status: 429 }) },
    "@/lib/origin": { normaliseOrigin: (value) => value },
    "@/lib/currencies": { toMinorUnits: (a) => Math.round(a * 100), fromMinorUnits: (a) => a / 100, MIN_CHARGE_MINOR: 200 },
    "@/lib/buyer-legal": { buyerLegalLinks: () => null },
    "@/lib/checkout-theme": ct,
  }, { process: { env: { STRIPE_PUBLISHABLE_KEY: "pk_test" } }, URL, Math, JSON, String });
  const res = await route.POST(new Request("https://quickpay.example/api/checkout-session", { method: "POST", body: JSON.stringify({ website_id: "web_1", button_id: "btn_1" }) }));
  return { status: res.status, body: await res.json(), created };
}

test("a published popup theme styles the Stripe form but never touches amount, currency, fee, account or metadata", async () => {
  const plainRun = await checkoutSession(null);
  const themed = await checkoutSession({ preset: "candy", amount: 1, currency: "usd", metadata: { evil: true } });
  assert.equal(plainRun.status, 200);
  assert.equal(themed.status, 200);
  const strip = ({ branding_settings, ...rest }) => rest;
  same(strip(themed.created[0].params), plainRun.created[0].params);
  same(themed.created[0].options, plainRun.created[0].options);
  assert.equal(plainRun.created[0].params.branding_settings, undefined);
  same(themed.created[0].params.branding_settings, { background_color: "#fff4fa", button_color: "#ff4fa3", border_style: "pill", font_family: "nunito" });
  assert.equal(themed.created[0].params.line_items[0].price_data.unit_amount, 1250);
  assert.equal(themed.created[0].params.line_items[0].price_data.currency, "eur");
  assert.equal(themed.created[0].params.payment_intent_data.application_fee_amount, 63);
  same(themed.created[0].params.metadata, { website_id: "web_1", button_id: "btn_1", button_name: "VIP" });

  const refused = await checkoutSession({ preset: "candy" }, { refuseBranding: true });
  assert.equal(refused.status, 200);
  assert.equal(refused.created.length, 2);
  assert.equal(refused.created[1].params.branding_settings, undefined);
  const failing = await checkoutSession({ preset: "candy" }, { fail: true });
  assert.equal(failing.status, 502);
  assert.equal(failing.created.length, 1);
});

test("a website's own checkout name, logo, icon and note reach Stripe on Pro and Network only", async () => {
  const identity = {
    checkoutDisplayName: "Second Brand",
    checkoutLogoUrl: "https://cdn.example.com/logo.png",
    checkoutIconUrl: "https://cdn.example.com/icon.png",
    checkoutMessage: "Keys arrive by email within a minute.",
  };
  const free = await checkoutSession({ preset: "candy" }, {}, identity, { accountType: "BASIC" });
  assert.equal(free.status, 200);
  assert.equal(free.created[0].params.branding_settings.display_name, undefined, "Free keeps Stripe's account branding");
  assert.equal(free.created[0].params.custom_text, undefined);

  const pro = await checkoutSession({ preset: "candy" }, {}, identity, { accountType: "PRO" });
  assert.equal(pro.status, 200);
  same(pro.created[0].params.branding_settings, {
    background_color: "#fff4fa",
    button_color: "#ff4fa3",
    border_style: "pill",
    font_family: "nunito",
    display_name: "Second Brand",
    logo: { type: "url", url: "https://cdn.example.com/logo.png" },
    icon: { type: "url", url: "https://cdn.example.com/icon.png" },
  });
  same(pro.created[0].params.custom_text, { submit: { message: "Keys arrive by email within a minute." } });
  // Nothing else about the payment changes.
  const strip = ({ branding_settings, custom_text, ...rest }) => rest;
  same(strip(pro.created[0].params), strip(free.created[0].params));

  const granted = await checkoutSession(null, {}, { checkoutDisplayName: "Granted" }, { accountType: "BASIC", grantedPlan: "NETWORK", grantedPlanUntil: null });
  same(granted.created[0].params.branding_settings, { display_name: "Granted" });

  // An image Stripe refuses never costs the sale: the checkout opens plain.
  const refused = await checkoutSession(null, { refuseLogo: true }, identity, { accountType: "PRO" });
  assert.equal(refused.status, 200);
  assert.equal(refused.created.length, 2);
  assert.equal(refused.created[1].params.branding_settings, undefined);
  assert.equal(refused.created[1].params.custom_text, undefined);
});

test("checkout identity input takes plain text and full https image links only", async () => {
  const lib = await loadModule("src/lib/checkout-identity.js", {}, { URL });
  same(lib.identityInput({ displayName: "  Shop   Two ", logoUrl: "https://cdn.example.com/a.png", iconUrl: "", message: null }).data, {
    checkoutDisplayName: "Shop Two",
    checkoutLogoUrl: "https://cdn.example.com/a.png",
    checkoutIconUrl: null,
    checkoutMessage: null,
  });
  for (const logoUrl of ["http://cdn.example.com/a.png", "javascript:alert(1)", "https://user:pw@cdn.example.com/a.png", "https://localhost/a.png", "/a.png"]) {
    assert.ok(lib.identityInput({ logoUrl }).error, logoUrl);
  }
  assert.ok(lib.identityInput({ displayName: "x".repeat(101) }).error);
  assert.ok(lib.identityInput({ message: "x".repeat(501) }).error);
  // The limit applies to the stored, percent-encoded form: 300 typed characters with accents grow past 500.
  const accented = `https://cdn.example.com/${"é".repeat(270)}.png`;
  assert.ok(accented.length < 500 && new URL(accented).toString().length > 500);
  assert.ok(lib.identityInput({ logoUrl: accented }).error);
  assert.ok(lib.identityInput({ displayName: 42 }).error);
  same(lib.checkoutIdentityParams({ checkoutDisplayName: "A" }, { accountType: "BASIC" }), { branding: {}, customText: null });
});

test("the public button endpoint returns only the published, sanitised theme", async () => {
  const theme = { preset: "terminal", branding: { shopName: "Mine" } };
  const route = await loadModule("src/app/api/checkout-button/route.js", {
    "@/lib/affiliate-visits": { countAffiliateVisitSafely: async () => false },
    "@/lib/guilds": { chargesEnabled: async () => true },
    "@/lib/prisma": { prisma: { checkoutButton: { findFirst: async () => ({ id: "btn_1", name: "Rank", price: 5, currency: "PLN", website: { checkoutTheme: theme, owner: { stripeAccountId: "acct_1", deletedAt: null } } }) } } },
    "@/lib/rate-limit": { currentCount: async () => 0, statusClientAllowed: async () => ({ ok: true }), statusSiteAllowed: async () => ({ ok: true }), rateLimit: async () => ({ ok: true }), clientIp: () => "1.1.1.1", tooManyRequests: () => null },
    "@/lib/checkout-theme": ct,
  });
  const url = new URL("https://quickpay.example/api/checkout-button?website_id=web_1&button_id=btn_1");
  const body = await (await route.GET(Object.assign(new Request(url), { nextUrl: url }))).json();
  assert.equal(body.button.price, 5);
  assert.equal(body.theme.branding.shopName, "Mine");
  assert.equal(body.theme.colors.background, "#050806");
  assert.equal("checkoutThemeDraft" in body.theme, false);
});

test("the widget applies only validated theme values and renders texts as text", async () => {
  const source = await readFile(new URL("../public/quickpay.v1.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /innerHTML|insertAdjacentHTML|outerHTML|document\.write|eval\(|new Function/);
  assert.match(source, /const HEX = \/\^#\[0-9a-f\]\{6\}\$\/i;/);
  assert.match(source, /event\.origin !== window\.location\.origin \|\| event\.source !== window\.parent/);
  assert.match(source, /safeLink\(branding\.logoUrl, \{ httpsOnly: true \}\)/);
  assert.match(source, /style\.setProperty/);
  for (const cssDefault of ["var(--qp-button,#611aa8)", "var(--qp-bg,#0d0a12)", "var(--qp-hover,#7a2bcc)", "var(--qp-radius,16px)"]) assert.ok(source.includes(cssDefault), cssDefault);
  const preview = await readFile(new URL("../src/app/popup-preview/route.js", import.meta.url), "utf8");
  assert.match(preview, /mode: "preview"/);
  const sandbox = await loadModule("src/lib/embed-sandbox.js", {}, { URLSearchParams, JSON, String });
  assert.match(sandbox.sandboxPage({ title: "x", options: {}, mode: "preview" }), /<script src="\/quickpay\.v1\.js" data-quickpay-preview><\/script>/);
  const editor = await readFile(new URL("../src/components/personalise/PopupThemeEditor.js", import.meta.url), "utf8");
  assert.match(editor, /src="\/popup-preview"/);
  assert.match(editor, /<ColorPicker/);
});

test("bot themes: the bot's module is generated from quickpay's and renders the same messages", async () => {
  const source = await readFile(new URL("../src/lib/bot-theme.js", import.meta.url), "utf8");
  const botPath = new URL("../../quickpay-bot/src/theme.js", import.meta.url);
  try {
    await access(botPath);
  } catch {
    return;
  }
  assert.equal(await readFile(botPath, "utf8"), toCommonJs(source), "run node scripts/sync-bot-theme.mjs");
  const i18nSource = await readFile(new URL("../src/lib/bot-i18n.js", import.meta.url), "utf8");
  assert.equal(await readFile(new URL("../../quickpay-bot/src/i18n.js", import.meta.url), "utf8"), toCommonJs(i18nSource), "run node scripts/sync-bot-theme.mjs");
  const require = createRequire(import.meta.url);
  const botTheme = require(botPath.pathname);
  const now = Date.UTC(2026, 11, 6);
  for (const preset of [null, ...bot.BOT_PRESETS.map((item) => item.theme)]) {
    for (const kind of ["shop", "checkout", "complete", "delivery", "purchases", "expired", "error"]) {
      const data = { listing: "x", hasMenu: true, url: "https://pay.test/x", product: "VIP", code: "C1" };
      same(plain(bot.renderBotMessage(kind, preset, data, now)), plain(botTheme.renderBotMessage(kind, preset, data, now)), kind);
    }
  }
});

function guildDb() {
  const rows = [
    { id: "111111111111111111", name: "Mine", botTheme: null, botThemeDraft: null, botThemeVariants: null, botThemePublishedAt: null },
    { id: "222222222222222222", name: "Theirs", botTheme: { preset: "royal" }, botThemeDraft: null, botThemeVariants: null, botThemePublishedAt: null },
  ];
  return {
    rows,
    prisma: {
      guild: {
        findUnique: async ({ where }) => {
          const row = rows.find((item) => item.id === where.id);
          return row ? JSON.parse(JSON.stringify(row)) : null;
        },
        update: async ({ where, data }) => {
          const row = rows.find((item) => item.id === where.id);
          Object.assign(row, JSON.parse(JSON.stringify(data)));
          return JSON.parse(JSON.stringify(row));
        },
      },
    },
  };
}

test("the bot design API lets only the server's managers edit it, and the bot reads the published theme", async () => {
  const db = guildDb();
  const managers = { "111111111111111111": OWNER };
  const session = { current: { user: { id: OWNER } } };
  const route = await loadModule("src/app/api/guilds/[id]/bot-theme/route.js", {
    "@/lib/session": { getSession: async () => session.current },
    "@/lib/workspace": workspaceFromSession({ getSession: async () => session.current }),
    "@/lib/prisma": { prisma: db.prisma },
    "@/lib/api": { ok: (data) => Response.json({ error: false, ...data }), fail: (message, status = 400) => Response.json({ error: true, message }, { status }) },
    "@/lib/guilds": { assertGuildManager: async (guildId, userId) => (managers[guildId] === userId ? { id: guildId } : null) },
    "@/lib/rate-limit": { currentCount: async () => 0, statusClientAllowed: async () => ({ ok: true }), statusSiteAllowed: async () => ({ ok: true }), rateLimit: async () => ({ ok: true }), tooManyRequests: () => Response.json({}, { status: 429 }) },
    "@/lib/theme-store": store,
    "@/lib/bot-theme": bot,
  }, { JSON, Number });
  const params = (id) => ({ params: Promise.resolve({ id }) });
  const post = (id, body) => route.POST(new Request("https://quickpay.example/x", { method: "POST", body: JSON.stringify(body) }), params(id));

  assert.equal((await post("222222222222222222", { action: "publish", theme: { preset: "arcade" } })).status, 404);
  assert.equal(db.rows[1].botTheme.preset, "royal");
  assert.equal((await post("../../etc", { action: "publish" })).status, 404);
  const bad = await post("111111111111111111", { action: "save_draft", theme: { texts: { payButton: "x".repeat(81) } } });
  assert.equal(bad.status, 422);
  const ok = await (await post("111111111111111111", { action: "publish", theme: { preset: "royal", texts: { shopTitle: "Treasury" } } })).json();
  assert.equal(ok.published.texts.shopTitle, "Treasury");
  session.current = null;
  assert.equal((await post("111111111111111111", { action: "publish" })).status, 401);

  const botRoute = await loadModule("src/app/api/bot/theme/route.js", {
    "@/lib/prisma": { prisma: db.prisma },
    "@/lib/bot-auth": { checkBotSecret: (request) => request.headers.get("authorization") === "Bearer bot" },
    "@/lib/bot-theme": bot,
  });
  const ask = (guild, auth = "Bearer bot") => {
    const url = new URL(`https://quickpay.example/api/bot/theme?guild_id=${guild}`);
    return botRoute.GET(Object.assign(new Request(url, { headers: { authorization: auth } }), { nextUrl: url }));
  };
  assert.equal((await ask("111111111111111111", "Bearer nope")).status, 401);
  assert.equal((await ask("abc")).status, 400);
  assert.equal((await (await ask("111111111111111111")).json()).theme.texts.shopTitle, "Treasury");
  assert.equal((await (await ask("333333333333333333")).json()).theme, null);
});

test("color picker files are identical in quickpay and quickshop", async () => {
  const quickshop = new URL("../../quickshop/", import.meta.url);
  try {
    await access(quickshop);
  } catch {
    return;
  }
  for (const file of ["src/lib/color.js", "src/lib/color-picker.js", "src/components/ui/ColorPicker.js"]) {
    assert.equal(await readFile(new URL(`../${file}`, import.meta.url), "utf8"), await readFile(new URL(file, quickshop), "utf8"), file);
  }
});
