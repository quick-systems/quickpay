import assert from "node:assert/strict";
import { test } from "node:test";

import { loadModule } from "./helpers.mjs";

const origin = await import("../src/lib/origin.js");
const settings = await loadModule("src/lib/website-settings.js", { "@/lib/origin": origin }, { URL });
const plain = (value) => JSON.parse(JSON.stringify(value));

test("website form errors follow the API rules", () => {
  assert.deepEqual(plain(settings.websiteFormErrors({ domain: "", redirectUrl: "" })), {
    origin: null,
    domain: settings.WEBSITE_URL_ERROR,
    redirectUrl: null,
  });
  assert.deepEqual(plain(settings.websiteFormErrors({ domain: "shop.example.com/store", redirectUrl: "" })), {
    origin: "https://shop.example.com",
    domain: null,
    redirectUrl: null,
  });
  assert.equal(
    settings.websiteFormErrors({ domain: "https://shop.example.com", redirectUrl: "https://other.example/thanks" }).redirectUrl,
    "The return address must be a full URL on https://shop.example.com"
  );
  assert.equal(settings.websiteFormErrors({ domain: "https://shop.example.com", redirectUrl: "/thanks" }).redirectUrl, origin.returnAddress("/thanks", "https://shop.example.com").error);
  assert.equal(settings.websiteFormErrors({ domain: "http://localhost:3000", redirectUrl: "http://localhost:3000/done" }).redirectUrl, null);
});

test("website changes only send what moved", () => {
  const saved = { domain: "https://shop.example.com", redirectUrl: "https://shop.example.com/thanks" };
  assert.deepEqual(plain(settings.websiteChanges(saved, { domain: "https://shop.example.com", redirectUrl: " https://shop.example.com/thanks " })), {});
  assert.deepEqual(plain(settings.websiteChanges(saved, { domain: "https://shop.example.com", redirectUrl: "" })), { redirectUrl: "" });
  assert.deepEqual(plain(settings.websiteChanges(saved, { domain: "https://shop.example.com", redirectUrl: "https://shop.example.com/done?x=1" })), {
    redirectUrl: "https://shop.example.com/done?x=1",
  });
});

test("a new origin resends the return page so the API checks it", () => {
  const saved = { domain: "https://shop.example.com", redirectUrl: null };
  assert.deepEqual(plain(settings.websiteChanges(saved, { domain: "store.example.com", redirectUrl: "" })), {
    domain: "https://store.example.com",
    redirectUrl: "",
  });
  assert.deepEqual(plain(settings.websiteChanges(saved, { domain: "nope nope", redirectUrl: "" })), {});
});

test("webhook URLs need https outside localhost", () => {
  assert.equal(settings.webhookUrlError(""), null);
  assert.equal(settings.webhookUrlError("https://api.example.com/hooks/quickpay"), null);
  assert.equal(settings.webhookUrlError("http://localhost:4000/hook"), null);
  assert.equal(settings.webhookUrlError("http://api.example.com/hook"), "Enter a valid https webhook URL");
  assert.equal(settings.webhookUrlError("not a url"), "Enter a valid https webhook URL");
});

test("the most used button currency becomes the default", () => {
  const buttons = [{ currency: "EUR" }, { currency: "PLN" }, { currency: "PLN" }, { currency: "USD" }];
  assert.deepEqual(plain(settings.currencySummary(buttons)), [
    { currency: "PLN", count: 2 },
    { currency: "EUR", count: 1 },
    { currency: "USD", count: 1 },
  ]);
  assert.equal(settings.dominantCurrency(buttons), "PLN");
  assert.equal(settings.dominantCurrency([{ currency: "EUR" }, { currency: "USD" }]), "EUR");
  assert.equal(settings.dominantCurrency([], "GBP"), "GBP");
});

test("return pages show as a path on the website origin", () => {
  assert.equal(settings.returnPath("https://shop.example.com/thanks?x=1", "https://shop.example.com"), "/thanks?x=1");
  assert.equal(settings.returnPath("https://shop.example.com/", "https://shop.example.com"), "/");
  assert.equal(settings.returnPath(null, "https://shop.example.com"), null);
  assert.equal(settings.returnPath("https://old.example/thanks", "https://shop.example.com"), "https://old.example/thanks");
});
