import assert from "node:assert/strict";
import { test } from "node:test";

import { loadModule } from "./helpers.mjs";

const origin = await import("../src/lib/origin.js");
const currencies = await loadModule("src/lib/currencies.js", {}, { Intl, Math });
const buttonInput = await loadModule("src/lib/button-input.js", { "@/lib/currencies": currencies }, { Math });
const settings = await loadModule("src/lib/website-settings.js", { "@/lib/origin": origin }, { URL });
const onboarding = await loadModule(
  "src/lib/onboarding.js",
  { "@/lib/button-input": buttonInput, "@/lib/website-settings": settings },
  { URL, Math }
);
const plain = (value) => JSON.parse(JSON.stringify(value));

const draft = (extra = {}) => ({
  domain: "shop.example.com",
  name: "",
  skipButton: false,
  buttonName: "VIP",
  price: "9.99",
  currency: "PLN",
  ...extra,
});

test("each new website step checks only its own fields", () => {
  assert.deepEqual(plain(onboarding.newWebsiteErrors("address", draft({ domain: "" }))), { domain: settings.WEBSITE_URL_ERROR });
  assert.deepEqual(plain(onboarding.newWebsiteErrors("address", draft())), {});
  assert.deepEqual(plain(onboarding.newWebsiteErrors("address", draft({ domain: "not a site" }))), { domain: settings.WEBSITE_URL_ERROR });
  assert.deepEqual(plain(onboarding.newWebsiteErrors("address", draft({ name: "n".repeat(61) }))), { name: "The name can be at most 60 characters" });
  assert.deepEqual(plain(onboarding.newWebsiteErrors("button", draft({ buttonName: " ", price: "0.5" }))), {
    buttonName: "Give the button a name",
    price: "Price must be at least 2.00 PLN",
  });
  assert.deepEqual(plain(onboarding.newWebsiteErrors("button", draft({ skipButton: true, buttonName: "" }))), {});
});

test("the first broken step is where the review sends you back to", () => {
  assert.equal(onboarding.firstInvalidStep(draft()), -1);
  assert.equal(onboarding.firstInvalidStep(draft({ domain: "" })), 0);
  assert.equal(onboarding.firstInvalidStep(draft({ price: "" })), 1);
  assert.equal(onboarding.firstInvalidStep(draft({ price: "", skipButton: true })), -1);
});

test("the payload matches what the website and button routes accept", () => {
  assert.deepEqual(plain(onboarding.newWebsitePayload(draft())), {
    website: { domain: "https://shop.example.com" },
    button: { name: "VIP", price: "9.99", currency: "PLN" },
  });
  assert.deepEqual(plain(onboarding.newWebsitePayload(draft({ domain: "http://localhost:3000/shop", name: "  Test   shop ", skipButton: true }))), {
    website: { domain: "http://localhost:3000", name: "Test shop" },
    button: null,
  });
});

test("API errors land on the step that can fix them", () => {
  assert.equal(onboarding.stepForApiError("This website is already registered"), "address");
  assert.equal(onboarding.stepForApiError("You have already added this website"), "address");
  assert.equal(onboarding.stepForApiError("Enter a valid website URL, for example https://shop.example.com"), "address");
  assert.equal(onboarding.stepForApiError("This account is being deleted"), "review");
  assert.equal(onboarding.stepForApiError(undefined), "review");
});

test("the seller checklist points at the first unfinished step", () => {
  const fresh = onboarding.sellerChecklist({});
  assert.equal(fresh.done, 0);
  assert.equal(fresh.next, 0);
  assert.equal(fresh.complete, false);
  assert.deepEqual(plain(fresh.steps.map((step) => step.id)), ["stripe", "place", "product", "share"]);

  const half = onboarding.sellerChecklist({ stripeReady: false, stripeConnected: true, places: 1, products: 2 });
  assert.deepEqual(plain(half.steps.map((step) => [step.id, step.done])), [["stripe", false], ["place", true], ["product", true], ["share", false]]);
  assert.equal(half.steps[0].started, true);
  assert.equal(half.steps[3].started, true, "something to share once a product exists");
  assert.equal(half.next, 0);
  assert.equal(half.done, 2);

  const shared = onboarding.sellerChecklist({ stripeReady: true, places: 1, products: 1 });
  assert.equal(shared.next, 3, "sharing is done only when a real sale comes in");

  const all = onboarding.sellerChecklist({ stripeReady: true, places: 1, products: 1, sales: 3 });
  assert.equal(all.complete, true);
  assert.equal(all.next, -1);
  assert.equal(all.done, all.total);
});
