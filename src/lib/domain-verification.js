import { randomBytes } from "node:crypto";
import { resolveTxt } from "node:dns/promises";

// A website proves its domain with a DNS TXT record before its checkout buttons take payments:
//
//   _quickpay-verify.<host>   TXT   "quickpay-verify=<token>"
//
// The token is random per website and kept on its row, so the record says nothing about the account. Changing a
// website's domain clears the proof, and a domain that is verified again later (DNS changed) is simply checked anew.
// Domains stay unique: one that another account claimed without verifying it for CLAIM_GRACE_MS can be taken over by
// an account that proves it with its own record (see claimableDomain), so nobody can hold a domain they do not control.
export const RECORD_PREFIX = "_quickpay-verify";
export const VALUE_PREFIX = "quickpay-verify=";
export const CLAIM_GRACE_MS = 48 * 60 * 60 * 1000;

export const newDomainToken = () => randomBytes(18).toString("base64url");

/** The host of a stored origin (https://shop.example.com), or null for a placeholder or an invalid one. */
export function domainHost(origin) {
  try {
    const url = new URL(origin);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.hostname.endsWith(".invalid") || url.hostname === "localhost") return null;
    return url.hostname;
  } catch {
    return null;
  }
}

/** Whether an origin is the seller's own machine (localhost and loopback), which has no DNS to prove and counts as theirs. */
export function localOrigin(origin) {
  try {
    const host = new URL(origin).hostname;
    return host === "localhost" || host.endsWith(".localhost") || host === "127.0.0.1" || host === "[::1]";
  } catch {
    return false;
  }
}

/** Whether a website set to this origin starts out verified: a product-pages-only shop or a local address. */
export const verifiedFromStart = (origin, linkOnly = false) => Boolean(linkOnly || localOrigin(origin));

/** The record the owner adds, or null when the domain cannot be verified by DNS (a product-pages-only shop). */
export function verificationRecord(origin, token) {
  const host = domainHost(origin);
  if (!host || !token) return null;
  return { type: "TXT", name: `${RECORD_PREFIX}.${host}`, value: `${VALUE_PREFIX}${token}` };
}

/**
 * Whether the domain publishes this token. Answers { ok, reason } and never throws: "not_found" when the name has no
 * TXT record, "mismatch" when it has records but none with the token, "lookup_failed" for any other DNS error.
 */
export async function checkDomainRecord(origin, token, resolve = resolveTxt) {
  const record = verificationRecord(origin, token);
  if (!record) return { ok: false, reason: "not_verifiable" };
  let answers;
  try {
    answers = await resolve(record.name);
  } catch (error) {
    if (error?.code === "ENOTFOUND" || error?.code === "ENODATA") return { ok: false, reason: "not_found" };
    return { ok: false, reason: "lookup_failed" };
  }
  const values = (answers ?? []).map((parts) => (Array.isArray(parts) ? parts.join("") : String(parts)).trim());
  return values.includes(record.value) ? { ok: true } : { ok: false, reason: values.length ? "mismatch" : "not_found" };
}

/** Whether a website may take payments through buttons on its own domain. Product-pages-only shops always may. */
export const domainVerified = (website) => Boolean(website?.linkOnly || website?.domainVerifiedAt);

/** Whether another account's claim on a domain can be taken over: unverified and older than the grace period. */
export function claimableDomain(existing, now = Date.now()) {
  if (!existing || existing.linkOnly || existing.domainVerifiedAt) return false;
  const since = existing.domainClaimedAt ?? existing.createdAt;
  const claimed = since instanceof Date ? since.getTime() : Date.parse(since);
  return Number.isFinite(claimed) && now - claimed >= CLAIM_GRACE_MS;
}

/**
 * Inside a transaction, before `userId` takes `domain`: "free" when nobody holds it, "own" when this account already
 * does, "taken" when another account holds it verified or still within its grace period. A stale unverified claim of
 * another account is released (its website keeps everything but gets a placeholder domain it can change) and "free"
 * is answered: that claim never proved the domain, and its buttons never took a payment.
 */
export async function takeDomain(tx, domain, userId, { exceptId = null, now = Date.now() } = {}) {
  const existing = await tx.website.findUnique({
    where: { domain },
    select: { id: true, ownerId: true, linkOnly: true, domainVerifiedAt: true, domainClaimedAt: true, createdAt: true },
  });
  if (!existing || existing.id === exceptId) return "free";
  if (existing.ownerId === userId) return "own";
  if (!claimableDomain(existing, now)) return "taken";
  await tx.website.update({
    where: { id: existing.id },
    data: { domain: `https://released-${randomBytes(8).toString("hex")}.invalid`, domainVerifiedAt: null },
    select: { id: true },
  });
  console.info(`website ${existing.id} lost its unverified claim on a domain another account added`);
  return "free";
}
