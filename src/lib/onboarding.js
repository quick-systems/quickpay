import { buttonName, buttonPrice } from "@/lib/button-input";
import { websiteFormErrors, websiteName } from "@/lib/website-settings";
import { msg } from "@/lib/i18n";

export const NEW_WEBSITE_STEPS = [
  { id: "address", label: msg("Address") },
  { id: "button", label: msg("First button") },
  { id: "review", label: msg("Review") },
];

export function newWebsiteErrors(stepId, draft) {
  if (stepId === "address" && draft.linkOnly) {
    const name = websiteName(draft.name);
    if (name.error) return { name: name.error };
    return name.value ? {} : { name: msg("Give your shop a name") };
  }

  if (stepId === "address") {
    const site = websiteFormErrors({ domain: draft.domain, redirectUrl: "", name: draft.name });
    const errors = {};
    if (site.domain) errors.domain = site.domain;
    if (site.name) errors.name = site.name;
    return errors;
  }

  if (stepId === "button") {
    if (draft.skipButton) return {};
    const errors = {};
    const name = buttonName(draft.buttonName);
    if (name.error) errors.buttonName = name.error;
    const price = buttonPrice(draft.price, draft.currency);
    if (price.error) errors.price = price.error;
    return errors;
  }

  return {};
}

export function firstInvalidStep(draft) {
  return NEW_WEBSITE_STEPS.findIndex((step) => Object.keys(newWebsiteErrors(step.id, draft)).length > 0);
}

export function newWebsitePayload(draft) {
  const button = draft.skipButton ? null : { name: String(draft.buttonName ?? "").trim(), price: draft.price, currency: draft.currency };
  if (draft.linkOnly) return { website: { linkOnly: true, name: websiteName(draft.name).value }, button };
  const site = websiteFormErrors({ domain: draft.domain, redirectUrl: "" });
  const website = { domain: site.origin ?? String(draft.domain ?? "").trim() };
  const name = websiteName(draft.name);
  if (name.value) website.name = name.value;
  return { website, button };
}

export function stepForApiError(message) {
  const text = String(message ?? "").toLowerCase();
  if (text.includes("website url") || text.includes("already registered") || text.includes("already added") || text.includes("shop a name")) return "address";
  return "review";
}

export function sellerChecklist({ stripeReady = false, stripeConnected = false, places = 0, products = 0, sales = 0 }) {
  const steps = [
    { id: "stripe", done: Boolean(stripeReady), started: Boolean(stripeConnected) },
    { id: "place", done: places > 0, started: false },
    { id: "product", done: products > 0, started: false },
    { id: "share", done: sales > 0, started: products > 0 },
  ];
  const done = steps.filter((step) => step.done).length;
  const next = steps.findIndex((step) => !step.done);
  return { steps, done, total: steps.length, next, complete: next === -1 };
}
