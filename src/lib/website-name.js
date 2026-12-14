import { englishT } from "@/lib/i18n";

export const WEBSITE_NAME_MAX = 60;

export function websiteName(value) {
  if (value === undefined || value === null) return { value: null };
  if (typeof value !== "string") return { error: "The name must be text" };
  const name = value.replace(/\s+/g, " ").trim();
  if (!name) return { value: null };
  if (/[\u0000-\u001f\u007f]/.test(name)) return { error: "The name cannot contain control characters" };
  if (name.length > WEBSITE_NAME_MAX) return { error: `The name can be at most ${WEBSITE_NAME_MAX} characters` };
  return { value: name };
}

export const isLinkOnlyDomain = (domain) => typeof domain === "string" && /^https:\/\/pages-[a-z0-9]+\.invalid$/.test(domain);

export function websiteLabel(website, t = englishT) {
  const name = typeof website?.name === "string" ? website.name.trim() : "";
  if (!name && isLinkOnlyDomain(website?.domain)) return t("Product pages");
  return name || website?.domain || "";
}
