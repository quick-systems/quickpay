import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { flush, json, runEmbed } from "./fake-dom.mjs";
import { checkoutThemeModule, loadModule } from "./helpers.mjs";

async function legalFlag() {
  return loadModule("src/lib/legal-flag.js", { "@/content/legal-v2": { DOCUMENTS: {}, LANGUAGES: [], OWNER_MARKER: "OWNER CONFIRMATION REQUIRED", legalText: () => null } }, { process: { env: {} }, String, JSON, console });
}

test("buyer legal links are absolute URLs from NEXTAUTH_URL and only exist while the flag is on", async () => {
  const { buyerLegalLinks } = await legalFlag();
  assert.equal(buyerLegalLinks({}), null);
  assert.equal(buyerLegalLinks({ LEGAL_V2_PUBLISHED: "false", NEXTAUTH_URL: "https://quickpay.example" }), null);
  assert.deepEqual({ ...buyerLegalLinks({ LEGAL_V2_PUBLISHED: "true", NEXTAUTH_URL: "https://quickpay.example/" }) }, {
    terms: "https://quickpay.example/terms?lang=en",
    privacy: "https://quickpay.example/privacy?lang=en",
  });
  assert.deepEqual({ ...buyerLegalLinks({ LEGAL_V2_PUBLISHED: "on" }) }, {
    terms: "http://localhost:3000/terms?lang=en",
    privacy: "http://localhost:3000/privacy?lang=en",
  });
});

const LEGAL = { terms: "https://quickpay.example/terms?lang=en", privacy: "https://quickpay.example/privacy?lang=en" };

async function checkoutSession(legal) {
  const button = {
    id: "btn_1",
    name: "VIP",
    price: 10,
    currency: "PLN",
    redirectUrl: null,
    website: { domain: "https://shop.example", redirectUrl: null, owner: { stripeAccountId: "acct_1", accountType: "BASIC", feePercentOverride: null, deletedAt: null } },
  };
  const route = await loadModule("src/app/api/checkout-session/route.js", {
    "@/lib/guilds": { chargesEnabled: async () => true },
    "@/lib/prisma": { prisma: { checkoutButton: { findFirst: async () => button } } },
    "@/lib/stripe": {
      getStripe: () => ({ checkout: { sessions: { create: async () => ({ client_secret: "cs_secret" }) } } }),
      isStripeConfigured: () => true,
      platformApplicationId: () => "ca_platform",
    },
    "@/lib/fees": { feePercentForUser: () => 5, applicationFee: () => 50 },
    "@/lib/rate-limit": {
      rateLimit: async () => ({ ok: true, count: 2 }),
      clientIp: () => "203.0.113.9",
      networkKey: (ip) => ip,
      tooManyRequests: () => new Response(null, { status: 429 }),
    },
    "@/lib/origin": { normaliseOrigin: (value) => value },
    "@/lib/currencies": { toMinorUnits: (a) => Math.round(a * 100), fromMinorUnits: (a) => a / 100, MIN_CHARGE_MINOR: 200 },
    "@/lib/legal-flag": { buyerLegalLinks: () => legal },
    "@/lib/checkout-theme": await checkoutThemeModule(),
  }, { process: { env: { STRIPE_PUBLISHABLE_KEY: "pk_test" } }, URL, Math });
  const response = await route.POST(new Request("https://quickpay.example/api/checkout-session", {
    method: "POST",
    body: JSON.stringify({ website_id: "web_1", button_id: "btn_1" }),
  }));
  return { status: response.status, body: await response.json() };
}

test("the embed checkout session reports legal links only when they are published", async () => {
  const off = await checkoutSession(null);
  assert.equal(off.status, 200);
  assert.deepEqual(Object.keys(off.body).sort(), ["client_secret", "error", "publishable_key", "stripe_account"]);
  const on = await checkoutSession(LEGAL);
  assert.deepEqual(on.body.legal, LEGAL);
  assert.equal(on.body.client_secret, "cs_secret");
});

test("the bot checkout and embed session routes take legal links from the shared helper", async () => {
  for (const path of ["src/app/api/bot/checkout/route.js", "src/app/api/checkout-session/route.js"]) {
    const source = await readFile(new URL(`../${path}`, import.meta.url), "utf8");
    assert.match(source, /import \{ buyerLegalLinks \} from "@\/lib\/legal-flag";/, path);
  }
});

async function openEmbed(legal, theme = undefined) {
  const mounted = [];
  const embed = await runEmbed({
    stripe: () => ({ initEmbeddedCheckout: async () => ({ mount: (target) => mounted.push(target), destroy: () => {} }) }),
    fetch: async (url) => {
      if (url.includes("/api/checkout-button")) {
        return json({ error: false, button: { name: "VIP", price: 10, currency: "PLN", sellable: true }, ...(theme === undefined ? {} : { theme }) });
      }
      return json({ error: false, client_secret: "cs", publishable_key: "pk", stripe_account: "acct_1", ...(legal === undefined ? {} : { legal }) });
    },
  });
  const button = embed.button();
  await button.click();
  await flush();
  const root = embed.dialogHost().shadowRoot;
  return { ...embed, root, mounted, button };
}

test("the embed applies a published theme from validated values only and renders its texts as text", async () => {
  const theme = {
    colors: { button: "#ff4fa3", background: "#fff4fa", text: "red;} body{display:none", buttonText: "#111111" },
    appearance: { radius: 28, buttonRadius: 999, borderWidth: 0, shadow: "strong", spacing: "roomy", width: "narrow", buttonShape: "pill", buttonVariant: "outline", fieldShape: "pill", fontStack: "Nunito,ui-rounded,sans-serif;}*{color:red" },
    branding: { shopName: "<img src=x onerror=alert(1)>", tagline: "Fast delivery", footer: "Thanks!", logoUrl: "javascript:alert(1)" },
    layout: { headerAlign: "center", summary: "top", mobile: "sheet" },
  };
  const { root, wrap } = await openEmbed(LEGAL, theme);
  const look = wrap();
  assert.equal(look.style.getPropertyValue("--qp-button"), "#ff4fa3");
  assert.equal(look.style.getPropertyValue("--qp-text"), "");
  assert.equal(look.style.getPropertyValue("--qp-font"), "");
  assert.equal(look.style.getPropertyValue("--qp-button-radius"), "999px");
  assert.equal(look.getAttribute("data-qp-variant"), "outline");
  const overlay = root.querySelector(".overlay");
  assert.equal(overlay.style.getPropertyValue("--qp-bg"), "#fff4fa");
  assert.equal(overlay.style.getPropertyValue("--qp-width"), "30rem");
  assert.equal(overlay.getAttribute("data-mobile"), "sheet");
  assert.equal(root.querySelector(".head").getAttribute("data-align"), "center");
  assert.equal(root.querySelector(".shop").textContent, "<img src=x onerror=alert(1)>");
  assert.equal(root.querySelector(".logo"), null);
  assert.equal(root.querySelector(".summary-name").textContent, "VIP");
  assert.match(root.querySelector(".summary-price").textContent, /10/);
  assert.equal(root.querySelector(".footer").textContent, "Thanks!");
  assert.ok(root.querySelector(".legal"));
  const plainRun = await openEmbed(LEGAL);
  assert.equal(plainRun.wrap().style.getPropertyValue("--qp-button"), "");
  assert.equal(plainRun.root.querySelector(".summary"), null);
  assert.equal(plainRun.root.querySelector(".footer"), null);
  assert.ok(plainRun.root.querySelector(".brand"));
});

test("the embed shows the legal notice with safe links only when the session reports them", async () => {
  const { root, mounted } = await openEmbed(LEGAL);
  assert.equal(mounted.length, 1);
  const notice = root.querySelector(".legal");
  assert.ok(notice, "notice rendered");
  assert.equal(notice.tagName, "p");
  assert.equal(notice.parentNode.className, "foot");
  const links = notice.children;
  assert.deepEqual(links.map((link) => [link.href, link.textContent, link.target, link.rel]), [
    [LEGAL.terms, "terms", "_blank", "noopener noreferrer"],
    [LEGAL.privacy, "privacy policy", "_blank", "noopener noreferrer"],
  ]);
  assert.match(notice.childNodes[0].textContent, /buying from the seller of this site/);

  await root.querySelector(".close").click();
  assert.equal(root.querySelector(".legal"), null);
});

test("the embed keeps its old behaviour when legal links are absent or unsafe", async () => {
  for (const legal of [undefined, null, {}, { terms: "javascript:alert(1)", privacy: LEGAL.privacy }, { terms: "http://evil.example/t", privacy: LEGAL.privacy }, { terms: LEGAL.terms }]) {
    const { root, mounted } = await openEmbed(legal);
    assert.equal(mounted.length, 1, JSON.stringify(legal));
    assert.equal(root.querySelector(".legal"), null, JSON.stringify(legal));
  }
});
