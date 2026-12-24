import { localeInput } from "@/lib/buyer-locale";

export const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$/;
export const SLUG_MAX = 48;
export const DESCRIPTION_MAX = 2000;
export const IMAGE_URL_MAX = 512;

// Words that would read as quickpay's own pages rather than a seller's product.
const RESERVED = new Set(["admin", "api", "auth", "dash", "docs", "help", "login", "new", "pay", "quickpay", "settings", "support", "terms", "privacy"]);

export function slugify(text) {
  const base = String(text ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[łđøßæœ]/g, (letter) => ({ ł: "l", đ: "d", ø: "o", ß: "ss", æ: "ae", œ: "oe" })[letter])
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, SLUG_MAX - 7)
    .replace(/-+$/g, "");
  return base.length >= 3 ? base : `product${base ? `-${base}` : ""}`;
}

export function suggestSlug(name, random = () => Math.random()) {
  const suffix = Array.from({ length: 5 }, () => "abcdefghjkmnpqrstuvwxyz23456789"[Math.floor(random() * 31)]).join("");
  return `${slugify(name)}-${suffix}`;
}

export function slugInput(value) {
  const slug = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (!SLUG_PATTERN.test(slug) || slug.includes("--")) {
    return { error: "Use 3-48 lowercase letters, numbers and single dashes, starting and ending with a letter or number" };
  }
  if (RESERVED.has(slug)) return { error: "That address is reserved. Pick another one" };
  return { value: slug };
}

export function descriptionInput(value) {
  if (value === null || value === undefined) return { value: null };
  if (typeof value !== "string") return { error: "The description must be text" };
  const text = value.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").replace(/\n{3,}/g, "\n\n").trim();
  if (text.length > DESCRIPTION_MAX) return { error: `The description can be at most ${DESCRIPTION_MAX} characters` };
  return { value: text || null };
}

export function imageUrlInput(value) {
  if (value === null || value === undefined || (typeof value === "string" && !value.trim())) return { value: null };
  if (typeof value !== "string") return { error: "Enter an https image link" };
  const text = value.trim();
  if (text.length > IMAGE_URL_MAX) return { error: `The image link can be at most ${IMAGE_URL_MAX} characters` };
  let url;
  try {
    url = new URL(text);
  } catch {
    return { error: "Enter an https image link" };
  }
  if (url.protocol !== "https:" || url.username || url.password) return { error: "Enter an https image link" };
  return { value: url.toString() };
}

export function pageSettingsInput(body, current) {
  const data = {};
  if (body?.slug !== undefined) {
    const slug = slugInput(body.slug);
    if (slug.error) return { error: slug.error };
    data.pageSlug = slug.value;
  }
  if (body?.description !== undefined) {
    const description = descriptionInput(body.description);
    if (description.error) return { error: description.error };
    data.description = description.value;
  }
  if (body?.imageUrl !== undefined) {
    const image = imageUrlInput(body.imageUrl);
    if (image.error) return { error: image.error };
    data.imageUrl = image.value;
  }
  if (body?.enabled !== undefined) {
    if (typeof body.enabled !== "boolean") return { error: "enabled must be true or false" };
    data.pageEnabled = body.enabled;
  }
  if (body?.locale !== undefined) {
    const locale = localeInput(body.locale);
    if (locale.error) return { error: locale.error };
    data.locale = locale.value;
  }
  const slug = data.pageSlug ?? current?.pageSlug ?? null;
  if ((data.pageEnabled ?? current?.pageEnabled) && !slug) return { error: "Choose the page address first" };
  if (Object.keys(data).length === 0) return { error: "Nothing to update" };
  return { data };
}

// A page is public only while it is switched on and its seller can still sell.
export function pageVisible(button) {
  if (!button?.pageEnabled || !button.pageSlug) return false;
  const website = button.website;
  const owner = website?.owner;
  if (!website || !owner) return false;
  if (owner.deletedAt || owner.deletionRequestedAt) return false;
  if (typeof website.domain === "string" && website.domain.startsWith("deleted-")) return false;
  return true;
}

// Same as getBaseUrl in lib/stripe, kept here so checkout code can build page links without the Stripe client.
export const siteUrl = () => String(globalThis.process?.env?.NEXTAUTH_URL || "http://localhost:3000").replace(/\/$/, "");

export const productPagePath = (slug) => `/p/${encodeURIComponent(slug)}`;

export function productPageUrl(base, slug) {
  return `${String(base).replace(/\/+$/, "")}${productPagePath(slug)}`;
}

// Link-only websites have no site of their own; their domain is a placeholder that never resolves.
export const linkOnlyDomain = (random) => `https://pages-${random}.invalid`;

export function shortDescription(text, max = 180) {
  const flat = String(text ?? "").replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s.,;:!?-]+$/, "")}…`;
}
