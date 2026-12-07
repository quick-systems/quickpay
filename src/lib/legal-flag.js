import { DOCUMENTS, LANGUAGES, OWNER_MARKER, legalText } from "@/content/legal-v2";

const ON = new Set(["1", "true", "on", "yes"]);
let warned = false;

export function legalDraftReasons() {
  const reasons = [];
  if (Object.values(DOCUMENTS).some((doc) => doc.status === "DRAFT")) reasons.push("documents are marked DRAFT");
  if (LANGUAGES.some((lang) => JSON.stringify(legalText(lang)).includes(OWNER_MARKER))) reasons.push(`documents still contain ${OWNER_MARKER}`);
  return reasons;
}

export function legalDraftBlocked(env = process.env) {
  if (env?.NODE_ENV !== "production") return false;
  if (ON.has(String(env?.LEGAL_V2_ALLOW_DRAFT ?? "").trim().toLowerCase())) return false;
  return legalDraftReasons().length > 0;
}

export function legalPublished(env = process.env) {
  if (!ON.has(String(env?.LEGAL_V2_PUBLISHED ?? "").trim().toLowerCase())) return false;
  if (!legalDraftBlocked(env)) return true;
  if (!warned) {
    warned = true;
    console.error(`LEGAL_V2_PUBLISHED is ignored in production: ${legalDraftReasons().join(" and ")}. Set LEGAL_V2_ALLOW_DRAFT=1 only to override on purpose.`);
  }
  return false;
}

export function legalPath(id, published) {
  const slug = DOCUMENTS[id]?.slug;
  if (!slug) return null;
  return published ? `/${slug}` : `/legal/preview/${slug}`;
}

export function buyerLegalLinks(env = process.env, locale = "en") {
  if (!legalPublished(env)) return null;
  const base = String(env?.NEXTAUTH_URL || "http://localhost:3000").replace(/\/+$/, "");
  const lang = locale === "pl" ? "pl" : "en";
  return { terms: `${base}/terms?lang=${lang}`, privacy: `${base}/privacy?lang=${lang}` };
}
