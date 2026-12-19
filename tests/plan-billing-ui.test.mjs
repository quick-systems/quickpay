import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import { loadModule, workspaceFromSession } from "./helpers.mjs";

const pure = { Intl, Math, JSON, URL };
const plans = await loadModule("src/lib/plans.js", {}, pure);
const i18n = await loadModule("src/lib/i18n.js", {}, pure);
const view = await loadModule("src/lib/plan-view.js", { "@/lib/i18n": i18n, "@/lib/plans": plans }, pure);

const indexSource = await readFile(new URL("../src/content/i18n/pl/index.js", import.meta.url), "utf8");
const parts = {};
for (const [, file] of indexSource.matchAll(/^import \w+ from "\.\/([\w-]+)\.js";$/gm)) {
  parts[`./${file}.js`] = { default: (await loadModule(`src/content/i18n/pl/${file}.js`, {})).default };
}
const index = await loadModule("src/content/i18n/pl/index.js", parts);
const pl = i18n.createT("pl", index.PL_MESSAGES, index.PL_API);

const status = (accountType, grantedPlan, grantedPlanUntil = null) => plans.planStatus({ accountType, grantedPlan, grantedPlanUntil });

test("the account page shows a covering grant as the plan and offers to cancel the subscription it makes pointless", () => {
  const owner = status("NETWORK", "NETWORK");
  assert.equal(owner.granted, true);
  assert.equal(view.planLabelText(owner), "Network, granted, no end date");
  assert.equal(view.planLabelText(owner, pl), "Network, przyznany bezterminowo");
  assert.equal(plans.redundantSubscription(owner), true);
  assert.equal(
    view.grantNoticeText(owner),
    "Network is granted to your account with no end date. Your Network subscription is still billed every month, although the grant already covers it. Cancel it to stop paying."
  );
  assert.equal(
    view.grantNoticeText({ ...owner, cancelAt: Date.parse("2027-01-14T10:00:00Z") }),
    "Network is granted to your account with no end date. Your Network subscription ends on 14 January 2027 and is not billed again."
  );
  assert.match(view.grantNoticeText(owner, pl), /Anuluj ją, aby przestać płacić\.$/);

  const timed = status("NETWORK", "NETWORK", new Date(Date.now() + 30 * 86_400_000));
  assert.equal(plans.redundantSubscription(timed), false);
  assert.match(view.planLabelText(timed), /^Network, granted until /);
  assert.match(view.grantNoticeText(timed), /Your Network subscription keeps it after the grant ends\.$/);
  assert.match(view.grantNoticeText(status("PRO", "NETWORK", new Date(Date.now() + 86_400_000))), /You also pay for Pro, which applies again when the grant ends\.$/);
  assert.equal(view.planLabelText(status("PRO", null)), "Pro");
});

test("the plan actions hide every switch a grant with no end date already gives, and keep the rest", async () => {
  const source = await readFile(new URL("../src/components/dash/PlanActions.js", import.meta.url), "utf8");
  assert.match(source, /planOffer\(status, card\.id\) === "checkout"/);
  assert.match(source, /planOffer\(status, card\.id\) === "change"/);
  const offered = (value) => ["PRO", "NETWORK"].filter((id) => ["checkout", "change"].includes(plans.planOffer(value, id)));
  assert.deepEqual(offered(status("NETWORK", "NETWORK")), []);
  assert.deepEqual(offered(status("PRO", "NETWORK")), []);
  assert.deepEqual(offered(status("BASIC", "NETWORK")), []);
  assert.deepEqual(offered(status("BASIC", "PRO")), ["NETWORK"]);
  assert.deepEqual(offered(status("PRO", "NETWORK", new Date(Date.now() + 86_400_000))), ["NETWORK"]);
  assert.deepEqual(offered(status("BASIC", "NETWORK", new Date(Date.now() + 86_400_000))), ["PRO", "NETWORK"]);
  assert.deepEqual(offered(status("PRO", null)), ["NETWORK"]);
});

const REACT = { useEffect() {}, useState: (value) => [typeof value === "function" ? value() : value, () => {}] };
const legal = await loadModule("src/lib/legal-client.js", {});
const redirect = await loadModule(
  "src/lib/stripe-redirect.js",
  { react: REACT, "@/lib/legal-client": legal },
  { JSON, AbortController, setTimeout, clearTimeout, DOMException }
);

function pageShow(persisted) {
  const event = new Event("pageshow");
  Object.defineProperty(event, "persisted", { value: persisted });
  return event;
}

test("a Stripe button never stays on Opening Stripe: failures clear it, and so does coming back with the back button", async () => {
  const answers = [
    () => Response.json({ error: true, message: "Could not open the billing portal" }, { status: 502 }),
    () => Promise.reject(new TypeError("Failed to fetch")),
    () => Response.json({ url: "https://billing.stripe.test/session" }),
  ];
  const states = [];
  const errors = [];
  const visits = [];
  const buttons = redirect.stripeButtons({ setBusy: (value) => states.push(value), request: async () => answers.shift()(), go: (url) => visits.push(url) });
  const onError = (result, key) => errors.push({ ...result, key });

  assert.equal(await buttons.open("details", "/api/subscription/portal", { return_to: "/dash/account" }, onError), false);
  assert.deepEqual(states, ["details", null]);
  assert.equal(errors[0].message, "Could not open the billing portal");
  assert.equal(await buttons.open("details", "/api/subscription/portal", {}, onError), false);
  assert.equal(states.at(-1), null);
  assert.equal(errors.length, 2);

  const page = new EventTarget();
  redirect.resetOnPageShow(buttons.reset, page);
  assert.equal(await buttons.open("details", "/api/subscription/portal", {}, onError), true);
  assert.deepEqual(visits, ["https://billing.stripe.test/session"]);
  assert.equal(states.at(-1), "details");
  page.dispatchEvent(pageShow(false));
  assert.equal(states.at(-1), "details");
  page.dispatchEvent(pageShow(true));
  assert.equal(states.at(-1), null);
});

test("a Stripe request that never answers gives up after the wait", async () => {
  const hanging = (input, init) =>
    new Promise((resolve, reject) => init.signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))));
  const result = await redirect.requestStripeUrl("/api/subscription/portal", {}, { request: redirect.timedFetch(10, hanging) });
  assert.deepEqual({ ...result }, { message: null, timedOut: true });
});

test("every plan and billing button on the account page uses the shared Stripe waiting state", async () => {
  const read = (path) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");
  for (const path of ["components/dash/PlanActions.js", "components/dash/BillingHistory.js", "components/dash/AccountActions.js"]) {
    const source = await read(path);
    assert.match(source, /usePlanStripe\(\)|useStripeRedirect\(/, path);
    assert.doesNotMatch(source, /window\.location\.(assign|href\s*=)/, path);
  }
  const quickshop = await readFile(new URL("../../quickshop/src/lib/stripe-redirect.js", import.meta.url), "utf8").catch(() => null);
  if (quickshop) assert.equal(await read("lib/stripe-redirect.js"), quickshop, "stripe-redirect.js must match quickshop");
});

test("cancel opens Stripe's own cancel page for the stored subscription and never cancels by itself", async () => {
  const billing = await loadModule("src/lib/plan-billing.js", {});
  let row = { accountType: "NETWORK", stripeCustomerId: "cus_1", stripeSubscriptionId: "sub_1", deletedAt: null };
  let subscription = { id: "sub_1", status: "active", cancel_at_period_end: false, cancel_at: null };
  const sessions = [];
  const stripe = {
    subscriptions: {
      retrieve: async () => subscription,
      cancel: async () => assert.fail("the app must never cancel by itself"),
      update: async () => assert.fail("the app must never change the subscription by itself"),
    },
    billingPortal: { sessions: { create: async (params) => (sessions.push(params), { url: "https://billing.stripe.test/cancel" }) } },
  };
  const route = await loadModule("src/app/api/subscription/cancel/route.js", {
    "@/lib/session": { getSession: async () => ({ user: { id: "user_1" } }) },
    "@/lib/workspace": workspaceFromSession({ getSession: async () => ({ user: { id: "user_1" } }) }),
    "@/lib/prisma": { prisma: { user: { findUnique: async () => row } } },
    "@/lib/api": {
      ok: (data) => Response.json({ error: false, ...data }),
      fail: (message, status = 400) => Response.json({ error: true, message }, { status }),
    },
    "@/lib/stripe": { getStripe: () => stripe, isStripeConfigured: () => true, getBaseUrl: () => "https://quickpay.test" },
    "@/lib/plan-billing": { ...billing, portalConfigId: async () => "bpc_managed" },
    "@/lib/plans": plans,
    "@/lib/origin": await loadModule("src/lib/origin.js", {}, { URL }),
  }, { URL, JSON });
  const post = () => route.POST(new Request("https://quickpay.test/api/subscription/cancel", { method: "POST", body: JSON.stringify({ return_to: "/dash/account" }) }));

  const response = await post();
  assert.equal(response.status, 200);
  assert.equal((await response.json()).url, "https://billing.stripe.test/cancel");
  assert.deepEqual(JSON.parse(JSON.stringify(sessions[0].flow_data)), {
    type: "subscription_cancel",
    subscription_cancel: { subscription: "sub_1" },
    after_completion: { type: "redirect", redirect: { return_url: "https://quickpay.test/dash/account?canceled=1" } },
  });
  assert.equal(sessions[0].configuration, "bpc_managed");

  subscription = { ...subscription, cancel_at_period_end: true };
  assert.equal((await post()).status, 409);
  row = { ...row, accountType: "BASIC", stripeSubscriptionId: null };
  assert.equal((await post()).status, 409);
});
