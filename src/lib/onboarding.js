import { buttonName, buttonPrice } from "@/lib/button-input";
import { websiteFormErrors } from "@/lib/website-settings";

export const NEW_WEBSITE_STEPS = [
  { id: "address", label: "Address" },
  { id: "button", label: "First button" },
  { id: "review", label: "Review" },
];

export function newWebsiteErrors(stepId, draft) {
  if (stepId === "address") {
    const site = websiteFormErrors({ domain: draft.domain, redirectUrl: "" });
    return site.domain ? { domain: site.domain } : {};
  }

  if (stepId === "button") {
    if (draft.skipButton) return {};
    const errors = {};
    const name = buttonName(draft.name);
    if (name.error) errors.name = name.error;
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
  const site = websiteFormErrors({ domain: draft.domain, redirectUrl: "" });
  const website = { domain: site.origin ?? String(draft.domain ?? "").trim() };
  const button = draft.skipButton ? null : { name: String(draft.name ?? "").trim(), price: draft.price, currency: draft.currency };
  return { website, button };
}

export function stepForApiError(message) {
  const text = String(message ?? "").toLowerCase();
  if (text.includes("website url") || text.includes("already registered") || text.includes("already added")) return "address";
  return "review";
}

export function sellerChecklist({ stripeReady = false, stripeConnected = false, places = 0, listings = 0, sales = 0 }) {
  const steps = [
    { id: "stripe", done: Boolean(stripeReady), started: Boolean(stripeConnected) },
    { id: "place", done: places > 0, started: false },
    { id: "listing", done: listings > 0, started: false },
    { id: "sale", done: sales > 0, started: false },
  ];
  const done = steps.filter((step) => step.done).length;
  const next = steps.findIndex((step) => !step.done);
  return { steps, done, total: steps.length, next, complete: next === -1 };
}
