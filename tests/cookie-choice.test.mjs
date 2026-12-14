import assert from "node:assert/strict";
import { test } from "node:test";

import { loadModule } from "./helpers.mjs";
import { loadJsx, render } from "./legal-helpers.mjs";

const VERSION = "2026-12-01";

function storage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
}

const blocked = {
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("blocked");
  },
  removeItem: () => {
    throw new Error("blocked");
  },
};

const lib = await loadModule("src/lib/cookie-choice.js", {});

test("the analytics choice is stored with the policy version and only an accepted current choice allows analytics", () => {
  const store = storage();
  assert.equal(lib.COOKIE_CHOICE_KEY, "qp-cookie-choice");
  assert.equal(lib.readCookieChoice(store, VERSION), null);
  assert.equal(lib.analyticsAllowed(store, VERSION), false);

  assert.equal(lib.saveCookieChoice(store, VERSION, false, new Date("2026-12-01T10:00:00Z")), true);
  assert.deepEqual(JSON.parse(store.getItem("qp-cookie-choice")), { version: VERSION, analytics: false, at: "2026-12-01T10:00:00.000Z" });
  assert.equal(lib.analyticsAllowed(store, VERSION), false);

  lib.saveCookieChoice(store, VERSION, true);
  assert.equal(lib.analyticsAllowed(store, VERSION), true);
  assert.equal(lib.analyticsAllowed(store, "2027-01-01"), false);
  assert.equal(lib.readCookieChoice(store, "2027-01-01"), null);

  lib.saveCookieChoice(store, VERSION, "yes");
  assert.equal(lib.analyticsAllowed(store, VERSION), false);

  store.setItem("qp-cookie-choice", "{broken");
  assert.equal(lib.analyticsAllowed(store, VERSION), false);
  store.setItem("qp-cookie-choice", JSON.stringify({ version: VERSION, analytics: "true" }));
  assert.equal(lib.readCookieChoice(store, VERSION), null);

  assert.equal(lib.clearCookieChoice(store), true);
  assert.equal(store.getItem("qp-cookie-choice"), null);
});

test("blocked browser storage never allows analytics and never throws", () => {
  assert.equal(lib.readCookieChoice(blocked, VERSION), null);
  assert.equal(lib.analyticsAllowed(blocked, VERSION), false);
  assert.equal(lib.saveCookieChoice(blocked, VERSION, true), false);
  assert.equal(lib.clearCookieChoice(blocked), false);
  assert.equal(lib.analyticsAllowed(undefined, VERSION), false);
});

async function gate(store) {
  const window = { localStorage: store, addEventListener() {}, removeEventListener() {}, dispatchEvent() {} };
  const react = {
    useSyncExternalStore: (_subscribe, snapshot) => snapshot(),
    useState: (value) => [value, () => {}],
    useCallback: (fn) => fn,
  };
  const globals = { window, Event: class {} };
  const hook = await loadJsx("src/components/legal/useCookieChoice.js", { react, "@/lib/cookie-choice": lib }, globals);
  return loadJsx("src/components/legal/AnalyticsGate.js", {
    react: { useEffect: () => {} },
    "@vercel/analytics/next": { Analytics: function Analytics() {
      return { type: "analytics", props: {} };
    } },
    "@/components/legal/useCookieChoice": hook,
  }, globals);
}

const loaded = async (module, props) => (await render(module.default(props))).some((node) => node.type === "analytics");

test("analytics never loads without consent: only after acceptance of the current cookie policy version", async () => {
  assert.equal(await loaded(await gate(storage()), { version: VERSION }), false);
  assert.equal(await loaded(await gate(blocked), { version: VERSION }), false);

  const rejected = storage({ "qp-cookie-choice": JSON.stringify({ version: VERSION, analytics: false }) });
  assert.equal(await loaded(await gate(rejected), { version: VERSION }), false);

  const accepted = storage({ "qp-cookie-choice": JSON.stringify({ version: VERSION, analytics: true }) });
  assert.equal(await loaded(await gate(accepted), { version: VERSION }), true);

  const outdated = storage({ "qp-cookie-choice": JSON.stringify({ version: "2025-01-01", analytics: true }) });
  assert.equal(await loaded(await gate(outdated), { version: VERSION }), false);
});

test("the layout always asks for the cookie choice, loads analytics through the gate and mounts the acceptance dialog", async () => {
  const { readFile } = await import("node:fs/promises");
  const layout = await readFile(new URL("../src/app/layout.js", import.meta.url), "utf8");
  assert.match(layout, /<AnalyticsGate version=\{cookieVersion\} \/>/);
  assert.match(layout, /<CookieConsent version=\{cookieVersion\} \/>/);
  assert.match(layout, /^\s+<LegalAcceptanceDialog \/>$/m);
  const consent = await readFile(new URL("../src/components/CookieConsent.js", import.meta.url), "utf8");
  assert.match(consent, /Accept analytics/);
  assert.doesNotMatch(consent, /qp-cookie-consent|Got it|useDismissibleNotice/);
});

test("the acceptance helper retries only after the user accepts in the dialog", async () => {
  const client = await loadModule("src/lib/legal-client.js", {}, { CustomEvent: class {} });
  const requests = [];
  const gateResponse = () =>
    Response.json({ error: true, code: "legal_acceptance_required", documents: [{ id: "terms", version: VERSION }] }, { status: 409 });
  const request = async (input) => {
    requests.push(input);
    return requests.length === 1 ? gateResponse() : Response.json({ ok: true });
  };

  const declined = await client.legalFetch("/api/stripe/connect", { method: "POST" }, { request, ask: async () => false });
  assert.equal(declined.status, 409);
  assert.equal(requests.length, 1);

  requests.length = 0;
  const asked = [];
  const ok = await client.legalFetch("/api/stripe/connect", { method: "POST" }, { request, ask: async (docs) => asked.push(docs) > 0 });
  assert.equal(ok.status, 200);
  assert.equal(requests.length, 2);
  assert.equal(asked[0][0].id, "terms");

  const other = await client.legalFetch("/x", {}, { request: async () => Response.json({ error: true }, { status: 409 }), ask: async () => assert.fail("not a legal gate") });
  assert.equal(other.status, 409);
  assert.equal(await client.requestLegalAcceptance([{ id: "terms" }], null), false);
});

test("withdrawing analytics consent stops events at once and reloads the page to drop the script", async () => {
  const gateModule = await gate(storage());
  const reloads = [];
  const reload = () => reloads.push(1);
  gateModule.applyConsent({ version: VERSION, analytics: true }, reload);
  assert.deepEqual(gateModule.consentedEvent({ url: "/a" }), { url: "/a" });
  gateModule.applyConsent(null, reload);
  assert.equal(gateModule.consentedEvent({ url: "/b" }), null);
  assert.equal(reloads.length, 0);
  gateModule.applyConsent({ version: VERSION, analytics: true }, reload);
  gateModule.applyConsent({ version: VERSION, analytics: false }, reload);
  assert.equal(gateModule.consentedEvent({ url: "/c" }), null);
  assert.equal(reloads.length, 1);
  gateModule.applyConsent({ version: VERSION, analytics: false }, reload);
  assert.equal(reloads.length, 1);
  const source = await (await import("node:fs/promises")).readFile(new URL("../src/components/legal/AnalyticsGate.js", import.meta.url), "utf8");
  assert.match(source, /<Analytics beforeSend=\{consentedEvent\} \/>/);
  assert.doesNotMatch(source, /<Analytics \/>/);
  assert.equal(source, await (await import("node:fs/promises")).readFile(new URL("../../quickshop/src/components/legal/AnalyticsGate.js", import.meta.url), "utf8"));
});
