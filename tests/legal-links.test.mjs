import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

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

class FakeElement {
  constructor(tag) {
    this.tagName = tag;
    this.children = [];
    this.listeners = {};
    this.className = "";
    this.textContent = "";
    this.parent = null;
    this.innerHTMLWrites = 0;
    this.attributes = {};
    const props = {};
    this.style = {
      setProperty: (name, value) => {
        props[name] = value;
      },
      removeProperty: (name) => {
        delete props[name];
      },
      getPropertyValue: (name) => props[name] ?? "",
    };
    const classes = new Set();
    this.classList = { add: (name) => classes.add(name), remove: (name) => classes.delete(name), contains: (name) => classes.has(name) };
  }
  append(...nodes) {
    for (const node of nodes) {
      if (node instanceof FakeElement) node.parent = this;
      this.children.push(node);
    }
  }
  appendChild(node) {
    this.append(node);
    return node;
  }
  remove() {
    if (this.parent) this.parent.children = this.parent.children.filter((child) => child !== this);
    this.parent = null;
  }
  replaceChildren(...nodes) {
    this.children = [];
    this.append(...nodes);
  }
  addEventListener(type, fn) {
    this.listeners[type] = fn;
  }
  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }
  getAttribute(name) {
    return this.attributes[name] ?? null;
  }
  removeAttribute(name) {
    delete this.attributes[name];
  }
  hasAttribute(name) {
    return name in this.attributes;
  }
  get childNodes() {
    return this.children;
  }
  insertBefore(node, reference) {
    if (node instanceof FakeElement) node.parent = this;
    const index = this.children.indexOf(reference);
    if (index === -1) this.children.push(node);
    else this.children.splice(index, 0, node);
    return node;
  }
  after(node) {
    if (!this.parent) return;
    node.parent = this.parent;
    this.parent.children.splice(this.parent.children.indexOf(this) + 1, 0, node);
  }
  querySelectorAll(selector) {
    const names = selector.split(",").map((part) => part.trim().replace(/^\./, ""));
    const out = [];
    const walk = (node) => {
      for (const child of node.children) {
        if (!(child instanceof FakeElement)) continue;
        if (names.some((name) => child.className.split(" ").includes(name))) out.push(child);
        walk(child);
      }
    };
    walk(this);
    return out;
  }
  set innerHTML(html) {
    this.innerHTMLWrites += 1;
    this.children = [];
    let modal = null;
    for (const [, name] of html.matchAll(/class="([^"]+)"/g)) {
      const element = new FakeElement("div");
      element.className = name;
      if (name === "quickpay-modal") {
        modal = element;
        this.append(element);
      } else (modal ?? this).append(element);
    }
  }
  querySelector(selector) {
    const name = selector.replace(/^\./, "");
    for (const child of this.children) {
      if (!(child instanceof FakeElement)) continue;
      if (child.className.split(" ").includes(name)) return child;
      const nested = child.querySelector(selector);
      if (nested) return nested;
    }
    return null;
  }
}

async function runEmbed(legal, theme = undefined) {
  const body = new FakeElement("body");
  const head = new FakeElement("head");
  const element = new FakeElement("quickpay-checkout-button");
  element.getAttribute = (name) => ({ "website-id": "web_1", "checkout-button-id": "btn_1" })[name] ?? null;
  const document = {
    currentScript: null,
    readyState: "complete",
    body,
    head,
    getElementById: () => null,
    querySelector: (selector) => body.querySelector(selector),
    querySelectorAll: () => [element],
    createElement: (tag) => new FakeElement(tag),
    addEventListener: () => {},
  };
  const mounted = [];
  const window = {
    location: { href: "https://shop.example/" },
    history: { replaceState: () => {} },
    Stripe: () => ({ initEmbeddedCheckout: async () => ({ mount: (target) => mounted.push(target), destroy: () => {} }) }),
  };
  const fetch = async (url) => {
    if (String(url).includes("/api/checkout-button")) {
      return Response.json({ error: false, button: { name: "VIP", price: 10, currency: "PLN", sellable: true }, ...(theme === undefined ? {} : { theme }) });
    }
    return Response.json({ error: false, client_secret: "cs", publishable_key: "pk", stripe_account: "acct_1", ...(legal === undefined ? {} : { legal }) });
  };
  const source = await readFile(new URL("../public/quickpay.v1.js", import.meta.url), "utf8");
  const context = vm.createContext({ document, window, URL, Response, HTMLScriptElement: class {}, console: { log: () => {}, warn: () => {} }, fetch });
  vm.runInContext(source, context);
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
  const button = element.children[0];
  await button.listeners.click();
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
  const overlay = body.querySelector(".quickpay-overlay");
  return { overlay, mounted, button };
}

test("the embed applies a published theme from validated values only and renders its texts as text", async () => {
  const theme = {
    colors: { button: "#ff4fa3", background: "#fff4fa", text: "red;} body{display:none", buttonText: "#111111" },
    appearance: { radius: 28, buttonRadius: 999, borderWidth: 0, shadow: "strong", spacing: "roomy", width: "narrow", buttonShape: "pill", buttonVariant: "outline", fieldShape: "pill", fontStack: "Nunito,ui-rounded,sans-serif;}*{color:red" },
    branding: { shopName: "<img src=x onerror=alert(1)>", tagline: "Fast delivery", footer: "Thanks!", logoUrl: "javascript:alert(1)" },
    layout: { headerAlign: "center", summary: "top", mobile: "sheet" },
  };
  const { overlay, button } = await runEmbed(LEGAL, theme);
  assert.equal(button.style.getPropertyValue("--qp-button"), "#ff4fa3");
  assert.equal(button.style.getPropertyValue("--qp-text"), "");
  assert.equal(button.style.getPropertyValue("--qp-font"), "");
  assert.equal(button.style.getPropertyValue("--qp-button-radius"), "999px");
  assert.equal(button.getAttribute("data-qp-variant"), "outline");
  assert.equal(overlay.style.getPropertyValue("--qp-bg"), "#fff4fa");
  assert.equal(overlay.style.getPropertyValue("--qp-width"), "30rem");
  assert.equal(overlay.getAttribute("data-mobile"), "sheet");
  const head = overlay.querySelector(".quickpay-head");
  assert.equal(head.getAttribute("data-align"), "center");
  assert.equal(overlay.querySelector(".quickpay-shop").textContent, "<img src=x onerror=alert(1)>");
  assert.equal(overlay.querySelector(".quickpay-logo"), null);
  assert.equal(overlay.querySelector(".quickpay-summary-name").textContent, "VIP");
  assert.match(overlay.querySelector(".quickpay-summary-price").textContent, /10/);
  assert.equal(overlay.querySelector(".quickpay-footer").textContent, "Thanks!");
  assert.ok(overlay.querySelector(".quickpay-legal"));
  const plainRun = await runEmbed(LEGAL);
  assert.equal(plainRun.button.style.getPropertyValue("--qp-button"), "");
  assert.equal(plainRun.overlay.querySelector(".quickpay-summary"), null);
  assert.equal(plainRun.overlay.querySelector(".quickpay-footer"), null);
  assert.ok(plainRun.overlay.querySelector(".quickpay-brand"));
});

test("the embed shows the legal notice with safe links only when the session reports them", async () => {
  const { overlay, mounted } = await runEmbed(LEGAL);
  assert.equal(mounted.length, 1);
  const notice = overlay.querySelector(".quickpay-legal");
  assert.ok(notice, "notice rendered");
  assert.equal(notice.tagName, "p");
  assert.equal(notice.parent.className, "quickpay-modal");
  assert.equal(notice.innerHTMLWrites, 0);
  const links = notice.children.filter((child) => child instanceof FakeElement);
  assert.deepEqual(links.map((link) => [link.href, link.textContent, link.target, link.rel]), [
    [LEGAL.terms, "terms", "_blank", "noopener noreferrer"],
    [LEGAL.privacy, "privacy policy", "_blank", "noopener noreferrer"],
  ]);
  assert.match(notice.children[0], /buying from the seller of this site/);

  overlay.querySelector(".quickpay-close").listeners.click();
  assert.equal(overlay.querySelector(".quickpay-legal"), null);
});

test("the embed keeps its old behaviour when legal links are absent or unsafe", async () => {
  for (const legal of [undefined, null, {}, { terms: "javascript:alert(1)", privacy: LEGAL.privacy }, { terms: "http://evil.example/t", privacy: LEGAL.privacy }, { terms: LEGAL.terms }]) {
    const { overlay, mounted } = await runEmbed(legal);
    assert.equal(mounted.length, 1, JSON.stringify(legal));
    assert.equal(overlay.querySelector(".quickpay-legal"), null, JSON.stringify(legal));
  }
});
