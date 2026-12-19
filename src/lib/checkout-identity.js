import { quickpayLimits } from "@/lib/plan-features";
import { msg } from "@/lib/i18n";

// Per-website checkout identity: the business name, logo and icon at the top of a website's Stripe
// Checkout, and a short note beside the pay button. A seller's Stripe account branding already sets one
// logo, icon and name for all their checkouts for free (Stripe Dashboard, Settings, Branding); this
// overrides them for one website, which Stripe's account settings cannot do. Only fields Stripe's
// Checkout Sessions API accepts are sent: branding_settings.display_name, .logo, .icon (type "url") and
// custom_text.submit.message. Nothing here changes Checkout's layout, and no CSS reaches Stripe.

export const IDENTITY_LIMITS = Object.freeze({ displayName: 100, url: 500, message: 500 });
export const IDENTITY_FIELDS = Object.freeze(["checkoutDisplayName", "checkoutLogoUrl", "checkoutIconUrl", "checkoutMessage"]);

const CONTROL = /[\u0000-\u001f\u007f]/;

function text(value, max, label) {
  if (value === null || value === undefined) return { value: null };
  if (typeof value !== "string") return { error: msg("{label} must be text", { label }) };
  const trimmed = value.replace(/\s+/g, " ").trim();
  if (!trimmed) return { value: null };
  if (trimmed.length > max) return { error: msg("{label} can be at most {max} characters", { label, max }) };
  return { value: trimmed };
}

function imageUrl(value, label) {
  if (value === null || value === undefined) return { value: null };
  if (typeof value !== "string") return { error: msg("{label} must be a link", { label }) };
  const trimmed = value.trim();
  if (!trimmed) return { value: null };
  if (trimmed.length > IDENTITY_LIMITS.url || CONTROL.test(trimmed)) return { error: msg("{label} link is too long", { label }) };
  let url;
  try {
    url = new URL(trimmed);
  } catch {
    return { error: msg("{label} must be a full https:// link", { label }) };
  }
  if (url.protocol !== "https:" || url.username || url.password || !url.hostname.includes(".")) {
    return { error: msg("{label} must be a full https:// link", { label }) };
  }
  // The stored form percent-encodes spaces and non-ASCII characters and can be longer than what was typed, so the
  // limit (and the database CHECK behind it) applies to it.
  const normalised = url.toString();
  if (normalised.length > IDENTITY_LIMITS.url) return { error: msg("{label} link is too long", { label }) };
  return { value: normalised };
}

/** Checks what the seller sent. Empty fields clear the override, so Stripe's account branding shows again. */
export function identityInput(body) {
  const value = body && typeof body === "object" ? body : {};
  const checks = {
    checkoutDisplayName: text(value.displayName, IDENTITY_LIMITS.displayName, msg("Business name")),
    checkoutLogoUrl: imageUrl(value.logoUrl, msg("Logo")),
    checkoutIconUrl: imageUrl(value.iconUrl, msg("Icon")),
    checkoutMessage: text(value.message, IDENTITY_LIMITS.message, msg("Note by the pay button")),
  };
  const errors = Object.values(checks).filter((check) => check.error).map((check) => check.error);
  if (errors.length) return { error: errors[0], errors };
  return { data: Object.fromEntries(Object.entries(checks).map(([key, check]) => [key, check.value])) };
}

export function hasIdentity(website) {
  return IDENTITY_FIELDS.some((field) => Boolean(website?.[field]));
}

/**
 * The Checkout Session parameters for a website's identity, or nothing when the seller's plan does not
 * include it (saved settings then stay, unused, until the plan does again).
 */
export function checkoutIdentityParams(website, seller) {
  if (!website || !quickpayLimits(seller).checkoutIdentity) return { branding: {}, customText: null };
  const branding = {};
  if (website.checkoutDisplayName) branding.display_name = website.checkoutDisplayName;
  if (website.checkoutLogoUrl) branding.logo = { type: "url", url: website.checkoutLogoUrl };
  if (website.checkoutIconUrl) branding.icon = { type: "url", url: website.checkoutIconUrl };
  const customText = website.checkoutMessage ? { submit: { message: website.checkoutMessage } } : null;
  return { branding, customText };
}
