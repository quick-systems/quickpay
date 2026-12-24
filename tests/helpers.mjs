import { readFile } from "node:fs/promises";
import vm from "node:vm";

export const PURE_MODULES = {
  "@/lib/locales": "src/lib/locales.js",
  "@/lib/site-lang": "src/lib/site-lang.js",
  "./locales.js": "src/lib/locales.js",
  "@/lib/buyer-locale": "src/lib/buyer-locale.js",
  "@/lib/picker-i18n": "src/lib/picker-i18n.js",
  "@/lib/pay-i18n": "src/lib/pay-i18n.js",
  "@/lib/bot-i18n": "src/lib/bot-i18n.js",
  "./bot-i18n.js": "src/lib/bot-i18n.js",
  "@/lib/currencies": "src/lib/currencies.js",
  "@/lib/roles": "src/lib/roles.js",
  "@/lib/tip-input": "src/lib/tip-input.js",
  "@/lib/product-input": "src/lib/product-input.js",
  "@/lib/role-subscriptions": "src/lib/role-subscriptions.js",
  "@/lib/domain-verification": "src/lib/domain-verification.js",
  "@/lib/discord-webhook": "src/lib/discord-webhook.js",
  "@/lib/notice-i18n": "src/lib/notice-i18n.js",
  "@/lib/website-name": "src/lib/website-name.js",
  "@/lib/billing-documents": "src/lib/billing-documents.js",
  "@/lib/guild-checkout": "src/lib/guild-checkout.js",
  "@/lib/payment-methods": "src/lib/payment-methods.js",
  "@/content/seller-guide": "src/content/seller-guide.js",
  "@/content/seller-guide-pl": "src/content/seller-guide-pl.js",
  "@/lib/docs-lang": "src/lib/docs-lang.js",
  "@/lib/page-lang": "src/lib/page-lang.js",
  "@/lib/plans": "src/lib/plans.js",
  "@/lib/plan-features": "src/lib/plan-features.js",
  "@/lib/plan-usage": "src/lib/plan-usage.js",
  "@/lib/checkout-identity": "src/lib/checkout-identity.js",
  "@/lib/plan-billing": "src/lib/plan-billing.js",
  "@/lib/issuer": "src/lib/issuer.js",
  "@/content/legal-v2/owner": "src/content/legal-v2/owner.js",
  "@/components/ui/styles": "src/components/ui/styles.js",
  "@/lib/roles": "src/lib/roles.js",
  "@/lib/product-input": "src/lib/product-input.js",
  "@/lib/role-subscriptions": "src/lib/role-subscriptions.js",
  "@/lib/discounts": "src/lib/discounts.js",
  "@/lib/affiliates": "src/lib/affiliates.js",
  "@/lib/product-pages": "src/lib/product-pages.js",
  "@/lib/commerce": "src/lib/commerce.js",
  "@/lib/affiliate-fraud": "src/lib/affiliate-fraud.js",
  "@/lib/promotions": "src/lib/promotions.js",
  "@/lib/notification-settings": "src/lib/notification-settings.js",
  // Route tests that do not look at seller notifications get a stand-in that posts nothing.
  "@/lib/seller-notifications": "tests/seller-notifications-stub.mjs",
  "@/lib/tip-text": "src/lib/tip-text.js",
  "@/lib/tip-input": "src/lib/tip-input.js",
  "@/lib/tip-i18n": "src/lib/tip-i18n.js",
  "@/lib/tip-feed": "src/lib/tip-feed.js",
  "@/lib/goal-progress": "src/lib/goal-progress.js",
  "@/lib/overlay-settings": "src/lib/overlay-settings.js",
  "@/lib/overlay-sound": "src/lib/overlay-sound.js",
  "@/lib/overlay-plan": "src/lib/overlay-plan.js",
  "@/lib/color": "src/lib/color.js",
  "@prisma/client": "tests/prisma-client-stub.mjs",
  "@/lib/account-extras": "src/lib/account-extras.js",
  "@/lib/account-extras-quickpay": "src/lib/account-extras-quickpay.js",
  "@/lib/i18n": "src/lib/i18n.js",
  "@/lib/bot-invite-state": "src/lib/bot-invite-state.js",
  "@/lib/customer-filters": "src/lib/customer-filters.js",
  "@/lib/product-slots": "src/lib/product-slots.js",
  "@/lib/button-schedule": "src/lib/button-schedule.js",
  "@/lib/product-stock": "src/lib/product-stock.js",
  "@/lib/checkout-stock": "src/lib/checkout-stock.js",
  "@/lib/product-availability": "src/lib/product-availability.js",
  "@/lib/product-i18n": "src/lib/product-i18n.js",
  "@/lib/product-copy": "src/lib/product-copy.js",
  "@/lib/button-input": "src/lib/button-input.js",
  "@/lib/website-subscriptions": "src/lib/website-subscriptions.js",
  "@/lib/subscription-i18n": "src/lib/subscription-i18n.js",
  "@/lib/webhook-events": "src/lib/webhook-events.js",
  "@/lib/webhook-endpoints": "src/lib/webhook-endpoints.js",
  "@/lib/api-keys": "src/lib/api-keys.js",
  "@/lib/api-pagination": "src/lib/api-pagination.js",
};

const PACKAGES = { react: () => import("react"), "node:crypto": () => import("node:crypto") };

// Website subscriptions, as the payment routes see them when a test does not look at subscriptions: every
// subscription event is a role subscription's, no sale is a subscription's, and no checkout is recurring. A test
// about website subscriptions passes the real modules.
const QUIET_MODULES = {
  "@/lib/stripe-gone": { forgetDeauthorizedAccount: async () => false },
  "@/lib/website-subscription-sync": {
    subscriptionEventKind: async () => "role",
    handleWebsiteSubscriptionEvent: async () => false,
    awaitedWebsiteSubscriptionPayment: async () => false,
    websiteSubscriptionSaleChanged: async () => null,
    reconcileWebsiteSubscriptions: async () => ({ checked: 0, recorded: 0, refreshed: 0, failed: 0, ended: 0 }),
    sweepEndedAccess: async () => 0,
  },
  "@/lib/website-subscription-checkout": {
    websiteSubscriptionCheckoutParams: async () => {
      throw new Error("website subscription checkout is not part of this test");
    },
    subscriptionReturnInfo: async () => ({}),
  },
};

// Stands in for @/lib/workspace next to a test's @/lib/session stand-in: whoever getSession returns acts in their own workspace.
export function workspaceFromSession(sessionModule) {
  const resolve = async () => {
    const session = sessionModule?.getSession ? await sessionModule.getSession() : null;
    const userId = session?.user?.id;
    if (!userId) return { response: Response.json({ error: true, message: "Not signed in" }, { status: 401 }) };
    return { userId, sellerId: userId, role: "owner", own: true, sellerName: null };
  };
  return { apiWorkspace: resolve, apiOwner: resolve, can: () => true, recordTeamEvent: async () => {} };
}

// Stands in for @/lib/workspace in route tests: the signed-in seller acting in their own workspace.
export function ownerWorkspace(sellerId) {
  const workspace = { userId: sellerId, sellerId, role: "owner", own: true, sellerName: null };
  const signedOut = { response: Response.json({ error: true, message: "Not signed in" }, { status: 401 }) };
  return {
    apiWorkspace: async () => (sellerId ? workspace : signedOut),
    apiOwner: async () => (sellerId ? workspace : signedOut),
    can: () => true,
    recordTeamEvent: async () => {},
  };
}

// Execute the real route with isolated service dependencies; no Stripe/DB writes.
export async function loadModule(path, dependencies, globals = {}) {
  const context = vm.createContext({ Response, Request, console, Date, ...globals });
  const source = await readFile(new URL(`../${path}`, import.meta.url), "utf8");
  const sourceModule = new vm.SourceTextModule(source, { context });
  await sourceModule.link(async (specifier) => {
    let exports = dependencies[specifier];
    if (!exports && PURE_MODULES[specifier]) exports = await loadModule(PURE_MODULES[specifier], {}, { Intl, Math, JSON, URL, ...globals });
    if (!exports && PACKAGES[specifier]) exports = await PACKAGES[specifier]();
    if (!exports && QUIET_MODULES[specifier]) exports = QUIET_MODULES[specifier];
    // Node's own modules, when a test does not stand in for them.
    if (!exports && specifier.startsWith("node:")) exports = await import(specifier);
    // The real sealing code, with the test's environment when it passes one.
    if (!exports && specifier === "@/lib/stored-secret") exports = await storedSecretModule({ ...TEST_SECRET_ENV, ...(globals.process?.env ?? {}) });
    if (!exports) throw new Error(`Missing test dependency: ${specifier}`);
    return new vm.SyntheticModule(Object.keys(exports), function () {
      for (const [name, value] of Object.entries(exports)) this.setExport(name, value);
    }, { context });
  });
  await sourceModule.evaluate();
  return sourceModule.namespace;
}

export async function checkoutThemeModule(globals = {}) {
  const color = await loadModule("src/lib/color.js", {}, globals);
  return loadModule("src/lib/checkout-theme.js", { "@/lib/color": color }, { URL, ...globals });
}

// Stands in for the database behind admin sessions (rows in rate_limits, see src/lib/admin-auth.js): the four
// statements admin-auth sends, kept in a Map. `clock` is the database's now().
export function adminSessionDb(clock = () => Date.now()) {
  const rows = new Map();
  const sql = (strings) => strings.join("?");
  return {
    rows,
    calls: 0,
    failing: false,
    async $executeRaw(strings, ...values) {
      this.calls += 1;
      if (this.failing) throw new Error("database unavailable");
      const text = sql(strings);
      if (text.includes("INSERT INTO")) {
        rows.set(values[0], { count: 1, resetAt: new Date(values[1]) });
        return 1;
      }
      if (text.includes("LIKE")) {
        const prefix = String(values[0]).replace(/%$/, "");
        let ended = 0;
        for (const [key, row] of [...rows]) {
          if (key.startsWith(prefix) && row.resetAt.getTime() > clock()) {
            rows.delete(key);
            ended += 1;
          }
        }
        return ended;
      }
      if (text.includes("DELETE")) return rows.delete(values[0]) ? 1 : 0;
      throw new Error(`unexpected statement: ${text}`);
    },
    async $queryRaw(strings, ...values) {
      this.calls += 1;
      if (this.failing) throw new Error("database unavailable");
      const [resetAt, key] = values;
      const row = rows.get(key);
      if (!row || row.resetAt.getTime() <= clock()) return [];
      row.resetAt = new Date(resetAt);
      return [{ key }];
    },
  };
}

// The parts of @/lib/admin-auth a login route test does not look at, next to its own checkPassword and sessionCookie.
export const adminAuthStubs = Object.freeze({
  adminAudit: () => {},
  adminCookieValue: async () => undefined,
  clearCookieHeaders: () => [],
  cookieHeader: (cookie) => `${cookie.name}=${cookie.value}; Path=/`,
  endSession: async () => null,
});

// A fixed test key for stored secrets (32 bytes, base64) and a test NEXTAUTH_SECRET for the data box.
export const TEST_SECRET_ENV = Object.freeze({
  NEXTAUTH_SECRET: "test-secret-for-the-data-box-0123456789",
  STORED_SECRETS_KEY: Buffer.alloc(32, 7).toString("base64"),
});

/** src/lib/stored-secret.js, sealing under `env` (the test STORED_SECRETS_KEY by default). */
export async function storedSecretModule(env = TEST_SECRET_ENV, consoleImpl = console) {
  const crypto = await import("node:crypto");
  return loadModule("src/lib/stored-secret.js", { "node:crypto": crypto }, { process: { env }, Buffer, console: consoleImpl });
}
