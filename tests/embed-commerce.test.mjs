import assert from "node:assert/strict";
import { test } from "node:test";

import { flush, json, runEmbed } from "./fake-dom.mjs";

const BUTTON = { id: "btn_1", name: "VIP", price: 10, currency: "EUR", sellable: true };
const SESSION = { error: false, client_secret: "cs_1", publishable_key: "pk_1", stripe_account: "acct_1" };
const PRICED = { ...SESSION, client_secret: "cs_2", pricing: { currency: "EUR", list: 10, total: 8, discount: { code: "SUMMER", amount: 2 }, referral: null } };
const THEME = { colors: {}, appearance: {}, branding: {}, layout: { summary: "top" } };

function fakeStripe() {
  const calls = { mounted: [], destroyed: 0 };
  const Stripe = () => ({
    initEmbeddedCheckout: async ({ clientSecret }) => ({ clientSecret, mount: (target) => calls.mounted.push(clientSecret), destroy: () => calls.destroyed++ }),
  });
  return { Stripe, calls };
}

function cookieJar(document) {
  const jar = new Map();
  const writes = [];
  Object.defineProperty(document, "cookie", {
    get: () => [...jar].map(([name, value]) => `${name}=${value}`).join("; "),
    set: (text) => {
      writes.push(text);
      const [pair] = text.split(";");
      const at = pair.indexOf("=");
      jar.set(pair.slice(0, at), pair.slice(at + 1));
    },
  });
  return { jar, writes };
}

function api({ codes = true, session = () => SESSION, referral = null } = {}) {
  return async (url, init = {}) => {
    if (url.includes("/api/checkout-button")) return json({ error: false, button: BUTTON, theme: THEME, labels: null, codes, ...(referral ? { referral } : {}) });
    const body = JSON.parse(init.body);
    const answer = session(body);
    return json(answer, answer.status ?? (answer.error ? 422 : 200));
  };
}

const posts = (embed) => embed.requests.filter((request) => request.method === "POST").map((request) => request.body);

test("a code is checked before the open checkout is replaced, and the popup shows the old and new price", async () => {
  const stripe = fakeStripe();
  const embed = await runEmbed({
    stripe: stripe.Stripe,
    fetch: api({ session: (body) => (body.code === "NOPE" ? { error: true, code_error: "invalid", message: "That code is not valid" } : body.code === "SUMMER" ? PRICED : SESSION) }),
  });
  await embed.button().click();
  await flush();
  const root = embed.dialogHost().shadowRoot;
  assert.deepEqual(stripe.calls.mounted, ["cs_1"]);

  await root.querySelector(".code-toggle").click();
  const form = () => root.querySelector(".code-form");
  root.querySelector(".code-input").value = "nope";
  await form().dispatch("submit");
  await flush();
  assert.equal(root.querySelector(".code-error").textContent, "That code is not valid");
  assert.equal(root.querySelector(".code-input").getAttribute("aria-invalid"), "true");
  assert.equal(stripe.calls.destroyed, 0, "a refused code leaves the open checkout alone");

  root.querySelector(".code-input").value = "summer";
  await form().dispatch("submit");
  await flush();
  assert.deepEqual(posts(embed).map((body) => body.code ?? null), [null, "NOPE", "SUMMER"]);
  assert.deepEqual(stripe.calls.mounted, ["cs_1", "cs_2"]);
  assert.equal(stripe.calls.destroyed, 1);
  assert.match(root.querySelector(".code-applied").textContent, /SUMMER applied/);
  assert.match(root.querySelector(".summary-was").textContent, /10/);
  assert.match(root.querySelector(".summary-price").textContent, /8/);

  await root.querySelector(".code-remove").click();
  await flush();
  assert.equal(posts(embed).at(-1).code, undefined);
  assert.equal(root.querySelector(".code-applied"), null);
  assert.equal(root.querySelector(".summary-was"), null);
});

test("the popup only offers a code field when the shop has codes", async () => {
  const embed = await runEmbed({ stripe: fakeStripe().Stripe, fetch: api({ codes: false }) });
  await embed.button().click();
  await flush();
  assert.equal(embed.dialogHost().shadowRoot.querySelector(".code"), null);
});

test("a referral link the server confirms is remembered first touch and sent with the checkout", async () => {
  let jar;
  const embed = await runEmbed({
    href: "https://shop.example/store?ref=alex",
    stripe: fakeStripe().Stripe,
    fetch: api({ referral: { code: "ALEX", days: 14 } }),
    before: ({ document }) => {
      jar = cookieJar(document);
    },
  });
  assert.match(embed.requests[0].url, /&ref=ALEX$/);
  assert.equal(jar.writes.length, 1);
  assert.match(jar.writes[0], /^qp_ref_web_1=ALEX\.\d+; Max-Age=1209600; Path=\/; SameSite=Lax; Secure$/);
  await embed.button().click();
  await flush();
  const [body] = posts(embed);
  assert.equal(body.ref, "ALEX");
  assert.ok(Math.abs(body.ref_at - Date.now()) < 60_000);

  let second;
  const later = await runEmbed({
    href: "https://shop.example/?ref=BO",
    stripe: fakeStripe().Stripe,
    fetch: api({ referral: { code: "BO", days: 14 } }),
    before: ({ document }) => {
      second = cookieJar(document);
      second.jar.set("qp_ref_web_1", "ALEX.1700000000000");
    },
  });
  assert.equal(second.writes.length, 0, "an earlier referral is kept");
  await later.button().click();
  await flush();
  assert.deepEqual([posts(later)[0].ref, posts(later)[0].ref_at], ["ALEX", 1700000000000]);
});

test("product pages hand the button over inline and send the page, but only from quickpay's own origin", async () => {
  const preload = JSON.stringify({ button: BUTTON, theme: THEME, labels: { buy: "Buy now" }, codes: false });
  const own = await runEmbed({
    href: "http://localhost:3000/p/vip-rank",
    script: { src: "http://localhost:3000/quickpay.v1.js", attributes: {} },
    buttons: [{ "website-id": "web_1", "checkout-button-id": "btn_1", page: "vip-rank", label: "Buy now", "data-quickpay-preload": preload }],
    stripe: fakeStripe().Stripe,
    fetch: api(),
  });
  assert.equal(own.requests.length, 0, "no lookup is needed");
  assert.equal(own.button().textContent, "Buy now");
  assert.equal(own.wrap().getAttribute("part"), "wrap");
  await own.button().click();
  await flush();
  assert.equal(posts(own)[0].page, "vip-rank");

  const foreign = await runEmbed({
    href: "https://evil.example/",
    buttons: [{ "website-id": "web_1", "checkout-button-id": "btn_1", "data-quickpay-preload": JSON.stringify({ button: { ...BUTTON, price: 0.01 } }) }],
    fetch: api(),
  });
  assert.equal(foreign.requests.length, 1, "another site cannot skip the lookup");
  assert.equal(foreign.button().textContent, "Buy VIP - 10.00 EUR");
});

test("a buyer's language on a product page goes along to the checkout, a lang on the seller's own site does not", async () => {
  const visit = async (attributes) => {
    const embed = await runEmbed({
      href: "http://localhost:3000/p/vip-rank",
      script: { src: "http://localhost:3000/quickpay.v1.js", attributes: {} },
      buttons: [{ "website-id": "web_1", "checkout-button-id": "btn_1", ...attributes }],
      stripe: fakeStripe().Stripe,
      fetch: api(),
    });
    await embed.button().click();
    await flush();
    return posts(embed)[0];
  };
  assert.equal((await visit({ page: "vip-rank", lang: "ja" })).lang, "ja");
  assert.equal("lang" in (await visit({ page: "vip-rank" })), false);
  assert.equal("lang" in (await visit({ page: "vip-rank", lang: "x\"y" })), false);
  assert.equal("lang" in (await visit({ lang: "ja" })), false);
});

test("a tip checkout shows the amount the supporter chose, not the button's base price", async () => {
  const stripe = fakeStripe();
  const tipButton = { ...BUTTON, id: "btn_tip", name: "Support the stream", price: 5, currency: "PLN", tip: { min: 2, max: 500, suggested: [5, 10, 50] } };
  const sent = [];
  const embed = await runEmbed({
    stripe: stripe.Stripe,
    buttons: [{ "website-id": "web_1", "checkout-button-id": "btn_tip" }],
    fetch: async (url, init = {}) => {
      if (url.includes("/api/checkout-button")) return json({ error: false, button: tipButton, theme: THEME, labels: null, codes: false });
      sent.push(JSON.parse(init.body));
      return json(SESSION);
    },
  });
  await embed.button().click();
  await flush();
  const root = embed.dialogHost().shadowRoot;
  root.querySelector(".tip").querySelector(".input").value = "50";
  await root.querySelector(".tip").dispatch("submit");
  await flush();
  assert.equal(Number(sent.at(-1).amount), 50);
  assert.deepEqual(stripe.calls.mounted, ["cs_1"]);
  assert.match(root.querySelector(".summary-price").textContent, /50/);
  assert.doesNotMatch(root.querySelector(".summary-price").textContent, /^\D*5[,.]00/);
});

test("a refused code entered while the checkout is still opening brings the checkout back", async () => {
  const stripe = fakeStripe();
  let release;
  const first = new Promise((resolve) => (release = resolve));
  let sessions = 0;
  const answer = api({ session: (body) => (body.code ? { error: true, code_error: "invalid", message: "no" } : SESSION) });
  const embed = await runEmbed({
    stripe: stripe.Stripe,
    fetch: async (url, init = {}) => {
      if (init.method === "POST" && ++sessions === 1) await first;
      return answer(url, init);
    },
  });
  await Promise.race([embed.button().click(), flush()]);
  const root = embed.dialogHost().shadowRoot;
  await root.querySelector(".code-toggle").click();
  root.querySelector(".code-input").value = "nope";
  await root.querySelector(".code-form").dispatch("submit");
  await flush();
  release();
  await flush();
  assert.deepEqual(stripe.calls.mounted, ["cs_1"]);
  assert.ok(root.querySelector(".state").hasAttribute("hidden"), "nothing keeps loading");
  assert.equal(root.querySelector(".code-error").textContent, "That code is not valid");
});

test("trying again after Stripe.js failed to load asks for it again", async () => {
  const stripe = fakeStripe();
  const embed = await runEmbed({ fetch: api() });
  await Promise.race([embed.button().click(), flush()]);
  const tags = () => embed.document.head.children.filter((node) => node.src === "https://js.stripe.com/v3/");
  assert.equal(tags().length, 1);
  const [failed] = tags();
  await failed.dispatch("error");
  await flush();
  assert.equal(tags().length, 0);
  const root = embed.dialogHost().shadowRoot;
  const retry = root.querySelector(".state").querySelector("button");
  await Promise.race([retry.click(), flush()]);
  assert.equal(tags().length, 1);
  assert.notEqual(tags()[0], failed);
  embed.window.Stripe = stripe.Stripe;
  await tags()[0].dispatch("load");
  await flush();
  assert.deepEqual(stripe.calls.mounted, ["cs_1"]);
});

test("buttons added after the page has loaded are drawn once, and take the buyer's return from paying", async () => {
  const stripe = fakeStripe();
  const embed = await runEmbed({ stripe: stripe.Stripe, fetch: api(), buttons: [], href: "https://shop.example/?quickpay=paid" });
  assert.equal(embed.requests.length, 0);
  assert.equal(embed.replaced.length, 0, "nothing to check the payment with yet");

  const view = embed.document.createElement("div");
  const host = embed.document.createElement("quickpay-checkout-button");
  host.setAttribute("website-id", "web_1");
  host.setAttribute("checkout-button-id", "btn_1");
  view.appendChild(host);
  await embed.insert(view);
  await embed.insert(view);
  assert.equal(embed.requests.length, 1, "the same element is not loaded twice");
  assert.deepEqual(embed.replaced, ["https://shop.example/"]);
  await host.shadowRoot.querySelector(".button").click();
  await flush();
  assert.deepEqual(stripe.calls.mounted, ["cs_1"]);
});
