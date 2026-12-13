import assert from "node:assert/strict";
import { test } from "node:test";

import { flush, json, runEmbed } from "./fake-dom.mjs";

const BUTTON = { id: "btn_1", name: "VIP", price: 10, currency: "PLN", sellable: true };
const SESSION = { error: false, client_secret: "cs_1", publishable_key: "pk_1", stripe_account: "acct_1" };

function api({ button = BUTTON, theme = null, labels = null, session = SESSION, sessionStatus = 200 } = {}) {
  return async (url) => {
    if (url.includes("/api/checkout-button")) return json(button.error ? button : { error: false, button, theme, labels });
    return json(session, sessionStatus);
  };
}

function fakeStripe() {
  const calls = { init: [], mounted: [], destroyed: 0 };
  const Stripe = (key, options) => {
    calls.init.push({ key, options });
    return {
      initEmbeddedCheckout: async ({ clientSecret }) => ({
        clientSecret,
        mount: (target) => calls.mounted.push(target),
        destroy: () => calls.destroyed++,
      }),
    };
  };
  return { Stripe, calls };
}

test("the documented snippet still works: website-id, checkout-button-id, label and the production API", async () => {
  const embed = await runEmbed({
    fetch: api(),
    buttons: [{ "website-id": "web_1", "checkout-button-id": "btn_1" }, { "website-id": "web_1", "checkout-button-id": "btn_2", label: "Get VIP" }],
  });
  assert.deepEqual(
    embed.requests.map((request) => request.url),
    [
      "https://quickpay.kotelek.dev/api/checkout-button?website_id=web_1&button_id=btn_1",
      "https://quickpay.kotelek.dev/api/checkout-button?website_id=web_1&button_id=btn_2",
    ]
  );
  const first = embed.button(0);
  assert.equal(first.tagName, "button");
  assert.equal(first.type, "button");
  assert.equal(first.textContent, "Buy VIP - 10.00 PLN");
  assert.equal(first.getAttribute("part"), "button");
  assert.equal(first.getAttribute("aria-haspopup"), "dialog");
  assert.equal(embed.button(1).textContent, "Get VIP");
  assert.equal(embed.hosts[0].children.length, 0, "the seller's element keeps an empty light DOM");
  assert.equal(embed.hosts[0].hasAttribute("aria-busy"), false);
  assert.equal(embed.document.head.children.length, 0, "no global stylesheet leaks into the host page");
});

test("translated labels from the server fill the button, the states and the popup", async () => {
  const labels = { buy: "Kup {name} - {price} {currency}", close: "Zamknij płatność", loading: "Otwieranie Stripe...", retry: "Spróbuj ponownie", extra: "ignored", cannotPay: "x".repeat(401) };
  const embed = await runEmbed({ fetch: api({ labels, session: { error: true, message: "boom" }, sessionStatus: 502 }) });
  assert.equal(embed.button().textContent, "Kup VIP - 10.00 PLN");
  await embed.button().click();
  await flush();
  const root = embed.dialogHost().shadowRoot;
  assert.equal(root.querySelector(".close").getAttribute("aria-label"), "Zamknij płatność");
  assert.equal(root.querySelector(".retry").textContent, "Spróbuj ponownie");
});

test("missing ids or an unknown button leave nothing behind and only warn", async () => {
  const missing = await runEmbed({ fetch: api(), buttons: [{ "website-id": "web_1" }] });
  assert.equal(missing.requests.length, 0);
  assert.match(missing.warnings.join("\n"), /missing website-id or checkout-button-id/);

  const unknown = await runEmbed({ fetch: api({ button: { error: true, message: "Unknown button" } }) });
  assert.equal(unknown.hosts[0].shadowRoot.children.length, 0);
  assert.equal(unknown.hosts[0].hasAttribute("aria-busy"), false);
  assert.match(unknown.warnings.join("\n"), /Unknown button/);

  const offline = await runEmbed({ fetch: async () => { throw new Error("offline"); } });
  assert.equal(offline.hosts[0].shadowRoot.children.length, 0);
});

test("a placeholder holds the button's place while it loads", async () => {
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  const embed = await runEmbed({ fetch: async (url) => { await gate; return api()(url); } });
  assert.ok(embed.hosts[0].shadowRoot.querySelector(".skeleton"));
  assert.equal(embed.hosts[0].getAttribute("aria-busy"), "true");
  release();
  await flush();
  assert.equal(embed.hosts[0].shadowRoot.querySelector(".skeleton"), null);
  assert.ok(embed.button());
});

test("a shop that cannot take payments shows a disabled button with a visible reason and never opens checkout", async () => {
  const embed = await runEmbed({ fetch: api({ button: { ...BUTTON, sellable: false } }) });
  const button = embed.button();
  assert.equal(button.disabled, true);
  const note = embed.hosts[0].shadowRoot.querySelector(".note");
  assert.equal(note.textContent, "This shop cannot take payments right now");
  assert.equal(button.getAttribute("aria-describedby"), note.id);
  await button.click();
  await flush();
  assert.equal(embed.requests.filter((request) => request.method === "POST").length, 0);
  assert.equal(embed.dialogHost(), null);
});

test("checkout opens in an isolated dialog, mounts Stripe in the page DOM and gives focus back on Escape", async () => {
  const stripe = fakeStripe();
  const embed = await runEmbed({ fetch: api(), stripe: stripe.Stripe, href: "https://shop.example/store?item=1" });
  const button = embed.button();
  await button.click();
  await flush();

  const post = embed.requests.find((request) => request.method === "POST");
  assert.equal(post.url, "https://quickpay.kotelek.dev/api/checkout-session");
  assert.deepEqual(post.body, { website_id: "web_1", button_id: "btn_1", return_url: "https://shop.example/store?item=1" });
  assert.deepEqual(JSON.parse(JSON.stringify(stripe.calls.init)), [{ key: "pk_1", options: { stripeAccount: "acct_1" } }]);

  const host = embed.dialogHost();
  assert.equal(host.parentNode, embed.document.body);
  assert.equal(host.style.getPropertyValue("z-index"), "2147483000");
  assert.equal(host.style.getPropertyPriority("position"), "important");
  assert.equal(stripe.calls.mounted.length, 1);
  assert.equal(stripe.calls.mounted[0], embed.frame());
  assert.equal(embed.frame().getAttribute("slot"), "frame");
  assert.ok(host.shadowRoot.querySelector("slot"));

  const overlay = embed.overlay();
  const modal = host.shadowRoot.querySelector(".modal");
  assert.ok(overlay.classList.contains("open"));
  assert.equal(modal.getAttribute("role"), "dialog");
  assert.equal(modal.getAttribute("aria-modal"), "true");
  assert.equal(modal.getAttribute("aria-label"), "VIP");
  assert.ok(host.shadowRoot.querySelector(".state").hasAttribute("hidden"));
  assert.equal(button.getAttribute("aria-expanded"), "true");
  assert.equal(embed.document.activeElement, host.shadowRoot.querySelector(".close"));
  assert.equal(embed.document.body.style.overflow, "hidden");

  await embed.document.dispatch("keydown", { key: "Escape" });
  assert.equal(overlay.classList.contains("open"), false);
  assert.equal(button.getAttribute("aria-expanded"), "false");
  assert.equal(embed.document.activeElement, button);
  assert.equal(stripe.calls.destroyed, 1);
  assert.equal(embed.frame().children.length, 0);
  assert.notEqual(embed.document.body.style.overflow, "hidden");
});

test("keyboard focus wraps inside the dialog", async () => {
  const embed = await runEmbed({ fetch: api(), stripe: fakeStripe().Stripe });
  await embed.button().click();
  await flush();
  const root = embed.dialogHost().shadowRoot;
  const [start, end] = root.querySelectorAll(".sentinel");
  await end.focus();
  assert.equal(embed.document.activeElement, root.querySelector(".close"));
  await start.focus();
  assert.equal(embed.document.activeElement, root.querySelector(".close"));
});

test("a failed checkout shows an error with a retry instead of vanishing", async () => {
  let attempts = 0;
  const stripe = fakeStripe();
  const embed = await runEmbed({
    stripe: stripe.Stripe,
    fetch: async (url) => {
      if (url.includes("/api/checkout-button")) return api()(url);
      attempts++;
      return attempts === 1 ? json({ error: true, message: "This website cannot take payments yet" }, 409) : json(SESSION);
    },
  });
  await embed.button().click();
  await flush();
  const root = embed.dialogHost().shadowRoot;
  const state = root.querySelector(".state");
  assert.equal(state.getAttribute("data-kind"), "error");
  assert.equal(state.getAttribute("role"), "alert");
  assert.match(state.textContent, /This shop cannot take payments right now/);
  assert.ok(embed.overlay().classList.contains("open"));
  await root.querySelector(".retry").click();
  await flush();
  assert.equal(attempts, 2);
  assert.equal(stripe.calls.mounted.length, 1);
  assert.ok(state.hasAttribute("hidden"));
});

test("closing while checkout loads never mounts a stale Stripe form", async () => {
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  const stripe = fakeStripe();
  const embed = await runEmbed({
    stripe: stripe.Stripe,
    fetch: async (url) => {
      if (url.includes("/api/checkout-button")) return api()(url);
      await gate;
      return json(SESSION);
    },
  });
  embed.button().click();
  await flush();
  await embed.dialogHost().shadowRoot.querySelector(".close").click();
  release();
  await flush();
  assert.equal(stripe.calls.mounted.length, 0);
});

test("outline and soft buttons adapt to a dark host page", async () => {
  const dark = await runEmbed({ fetch: api(), background: "rgb(11, 11, 14)" });
  assert.equal(dark.wrap().getAttribute("data-tone"), "dark");
  const tailwind = await runEmbed({ fetch: api(), background: "oklch(0.21 0.006 285.885)" });
  assert.equal(tailwind.wrap().getAttribute("data-tone"), "dark");
  const light = await runEmbed({ fetch: api(), background: "rgb(245, 245, 247)" });
  assert.equal(light.wrap().getAttribute("data-tone"), "light");
  const transparent = await runEmbed({ fetch: api() });
  assert.equal(transparent.wrap().getAttribute("data-tone"), "light");
});

test("?quickpay=paid is removed from the address bar after a payment", async () => {
  const embed = await runEmbed({ fetch: api(), href: "https://shop.example/store?item=1&quickpay=paid" });
  assert.deepEqual(embed.replaced, ["https://shop.example/store?item=1"]);
});

test("a buyer back from a bank page sees the checkout again when the payment did not go through", async () => {
  const href = "https://shop.example/store?item=1&quickpay=paid&quickpay_session=cs_test_abc12345";
  const status = (body, code = 200) => async (url) => (url.includes("session_id=") ? json(body, code) : api()(url));

  const paid = await runEmbed({ fetch: status({ error: false, status: "complete", payment_status: "paid", button_id: "btn_1" }), href });
  await flush();
  assert.deepEqual(paid.replaced, ["https://shop.example/store?item=1"]);
  assert.equal(paid.requests.at(-1).url, "https://quickpay.kotelek.dev/api/checkout-session?website_id=web_1&session_id=cs_test_abc12345");
  assert.equal(paid.dialogHost(), null);

  const stripe = fakeStripe();
  const canceled = await runEmbed({ fetch: status({ error: false, status: "open", payment_status: "unpaid", button_id: "btn_1" }), href, stripe: stripe.Stripe });
  await flush();
  const root = canceled.dialogHost().shadowRoot;
  assert.equal(root.querySelector(".state").getAttribute("data-kind"), "error");
  assert.equal(root.querySelector(".state-title").textContent, "Checkout canceled");
  assert.equal(root.querySelector(".state-text").textContent, "No charge was made");
  assert.equal(stripe.calls.mounted.length, 0);
  root.querySelector(".retry").click();
  await flush();
  assert.equal(canceled.requests.filter((request) => request.method === "POST").length, 1);
  assert.equal(stripe.calls.mounted.length, 1);

  const other = await runEmbed({ fetch: status({ error: true, message: "Unknown checkout" }, 404), href });
  await flush();
  assert.equal(other.dialogHost(), null);
});

const sandboxScript = (config, origin = "http://localhost:3000") => ({ src: `${origin}/quickpay.v1.js`, attributes: { "data-quickpay-sandbox": JSON.stringify(config) } });

test("test mode on quickpay's own pages runs the real checkout call as a dry run and never loads Stripe", async () => {
  const stripe = fakeStripe();
  const embed = await runEmbed({
    href: "http://localhost:3000/admin/embed-sandbox?t=x",
    script: sandboxScript({}),
    stripe: stripe.Stripe,
    fetch: api({ session: { error: false, dry_run: true, legal: { terms: "http://localhost:3000/terms", privacy: "http://localhost:3000/privacy" } } }),
  });
  assert.equal(embed.requests[0].url, "http://localhost:3000/api/checkout-button?website_id=web_1&button_id=btn_1");
  await embed.button().click();
  await flush();
  const post = embed.requests.find((request) => request.method === "POST");
  assert.equal(post.body.dry_run, true);
  assert.equal(stripe.calls.init.length, 0);
  assert.equal(stripe.calls.mounted.length, 0);
  const root = embed.dialogHost().shadowRoot;
  assert.equal(root.querySelector(".state").getAttribute("data-kind"), "test");
  assert.match(root.querySelector(".test").textContent, /no checkout session was created and nothing can be charged/);
  assert.ok(root.querySelector(".legal"));
});

test("test mode options only change the look and are ignored outside quickpay", async () => {
  const styled = await runEmbed({
    href: "http://localhost:3000/admin/embed-sandbox",
    script: sandboxScript({ variant: "outline", shape: "pill", state: "unavailable" }),
    fetch: api(),
  });
  assert.equal(styled.wrap().getAttribute("data-qp-variant"), "outline");
  assert.equal(styled.wrap().style.getPropertyValue("--qp-button-radius"), "999px");
  assert.equal(styled.button().disabled, true);

  const loading = await runEmbed({ href: "http://localhost:3000/x", script: sandboxScript({ state: "loading" }), fetch: api() });
  assert.equal(loading.requests.length, 0);
  assert.ok(loading.hosts[0].shadowRoot.querySelector(".skeleton"));

  const opened = await runEmbed({ href: "http://localhost:3000/x", script: sandboxScript({ open: true }), fetch: api({ session: { error: false, dry_run: true } }) });
  assert.ok(opened.overlay().classList.contains("open"));
  assert.equal(opened.document.activeElement, null, "opening on load does not steal focus");

  const junk = await runEmbed({ href: "http://localhost:3000/x", script: sandboxScript({ variant: "neon", shape: "blob", state: "hacked" }), fetch: api() });
  assert.equal(junk.wrap().hasAttribute("data-qp-variant"), false);
  assert.equal(junk.wrap().style.getPropertyValue("--qp-button-radius"), "");
  assert.equal(junk.button().disabled, false);

  const broken = await runEmbed({ href: "http://localhost:3000/x", script: { src: "http://localhost:3000/quickpay.v1.js", attributes: { "data-quickpay-sandbox": "{nope" } }, fetch: api() });
  assert.equal(broken.button().disabled, false);

  const stripe = fakeStripe();
  const thirdParty = await runEmbed({
    href: "https://shop.example/",
    script: sandboxScript({ state: "unavailable", variant: "soft" }, "https://quickpay.kotelek.dev"),
    stripe: stripe.Stripe,
    fetch: api(),
  });
  assert.equal(thirdParty.button().disabled, false);
  assert.equal(thirdParty.wrap().hasAttribute("data-qp-variant"), false);
  await thirdParty.button().click();
  await flush();
  assert.equal("dry_run" in thirdParty.requests.find((request) => request.method === "POST").body, false);
  assert.equal(stripe.calls.mounted.length, 1);
});

test("the popup design editor preview still speaks the same message protocol", async () => {
  let listener = null;
  const ready = [];
  const embed = await runEmbed({
    href: "http://localhost:3000/popup-preview",
    script: { src: "http://localhost:3000/quickpay.v1.js", attributes: { "data-quickpay-preview": "" } },
    fetch: api(),
    before: ({ window }) => {
      window.parent = { postMessage: (message, origin) => ready.push([message.type, origin]) };
      window.addEventListener = (type, fn) => {
        if (type === "message") listener = fn;
      };
    },
  });
  assert.equal(embed.requests.length, 0);
  assert.deepEqual(ready, [["quickpay:preview-ready", "http://localhost:3000"]]);
  assert.ok(listener);
  const parent = embed.window.parent;
  listener({ origin: "https://evil.example", source: parent, data: { type: "quickpay:preview", button: { name: "Nope" } } });
  assert.equal(embed.button(), null);
  listener({ origin: "http://localhost:3000", source: parent, data: { type: "quickpay:preview", theme: { colors: { button: "#123456" } }, button: { name: "Gold", price: 5, currency: "EUR" }, open: true } });
  assert.equal(embed.button().textContent, "Buy Gold - 5.00 EUR");
  assert.equal(embed.wrap().style.getPropertyValue("--qp-button"), "#123456");
  const root = embed.dialogHost().shadowRoot;
  assert.equal(root.querySelector(".state").getAttribute("data-kind"), "preview");
  assert.ok(root.querySelector(".mock"));
  assert.equal(embed.document.activeElement, null);
});
