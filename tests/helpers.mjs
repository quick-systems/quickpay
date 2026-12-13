import { readFile } from "node:fs/promises";
import vm from "node:vm";

export const PURE_MODULES = {
  "@/lib/locales": "src/lib/locales.js",
  "./locales.js": "src/lib/locales.js",
  "@/lib/pay-i18n": "src/lib/pay-i18n.js",
  "@/lib/bot-i18n": "src/lib/bot-i18n.js",
  "./bot-i18n.js": "src/lib/bot-i18n.js",
  "@/lib/currencies": "src/lib/currencies.js",
  "@/lib/discord-webhook": "src/lib/discord-webhook.js",
  "@/lib/notice-i18n": "src/lib/notice-i18n.js",
  "@/lib/website-name": "src/lib/website-name.js",
  "@/lib/billing-documents": "src/lib/billing-documents.js",
  "@/lib/payment-methods": "src/lib/payment-methods.js",
  "@/content/seller-guide": "src/content/seller-guide.js",
  "@/lib/plans": "src/lib/plans.js",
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
  "@/lib/tip-text": "src/lib/tip-text.js",
  "@/lib/tip-input": "src/lib/tip-input.js",
  "@/lib/tip-i18n": "src/lib/tip-i18n.js",
  "@/lib/tip-feed": "src/lib/tip-feed.js",
  "@/lib/goal-progress": "src/lib/goal-progress.js",
  "@prisma/client": "tests/prisma-client-stub.mjs",
  "@/lib/account-extras": "src/lib/account-extras.js",
  "@/lib/i18n": "src/lib/i18n.js",
};

const PACKAGES = { react: () => import("react") };

// Execute the real route with isolated service dependencies; no Stripe/DB writes.
export async function loadModule(path, dependencies, globals = {}) {
  const context = vm.createContext({ Response, Request, console, Date, ...globals });
  const source = await readFile(new URL(`../${path}`, import.meta.url), "utf8");
  const sourceModule = new vm.SourceTextModule(source, { context });
  await sourceModule.link(async (specifier) => {
    let exports = dependencies[specifier];
    if (!exports && PURE_MODULES[specifier]) exports = await loadModule(PURE_MODULES[specifier], {}, { Intl, Math, JSON, URL, ...globals });
    if (!exports && PACKAGES[specifier]) exports = await PACKAGES[specifier]();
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
