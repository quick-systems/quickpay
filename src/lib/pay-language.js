import { prisma } from "@/lib/prisma";
import { getBaseUrl, getStripe } from "@/lib/stripe";
import { applicationFee, feePercentForUser } from "@/lib/fees";
import { PLAN_FIELDS } from "@/lib/plans";
import { buyerInvoicesFor } from "@/lib/billing-documents";
import { paymentCheckoutParams, subscriptionCheckoutParams } from "@/lib/guild-checkout";
import { stripeLocale } from "@/lib/locales";

const STRIPE_CALL = { timeout: 8_000, maxNetworkRetries: 1 };
// Stripe takes no session that closes in less than 30 minutes.
const SHORTEST_S = 31 * 60;
// A link lives no longer than the 24 hours Stripe gives a session, however often its language changes.
const LONGEST_MS = 24 * 60 * 60 * 1000;
const OPEN = ["PENDING", "CANCELED"];
// On a session closed for its replacement, so its expired event does not close the pay link (see handleExpired).
export const REPLACED = "replaced";

const OWNER_SELECT = {
  id: true,
  stripeAccountId: true,
  ...PLAN_FIELDS,
  feePercentOverride: true,
  deletedAt: true,
  deletionRequestedAt: true,
};

const LINK_SELECT = { id: true, url: true, sessionId: true, status: true, guildId: true, sellerId: true, codeId: true, expiresAt: true, createdAt: true };

const idOf = (value) => (typeof value === "string" ? value : value?.id ?? null);
const readLink = (id) => prisma.payLink.findUnique({ where: { id }, select: LINK_SELECT });
const isOpen = (link, now) => Boolean(link) && OPEN.includes(link.status) && link.expiresAt > now;

async function closeSession(stripe, sessionId, options) {
  try {
    await stripe.checkout.sessions.expire(sessionId, {}, options);
    return "expired";
  } catch {
    const session = await stripe.checkout.sessions.retrieve(sessionId, {}, options).catch(() => null);
    return session?.status ?? "unknown";
  }
}

async function paramsInLanguage({ stripe, session, link, owner, locale, expiresAt }) {
  const item = session.line_items?.data?.[0];
  if (!item?.price) return null;
  const { [REPLACED]: _, ...metadata } = session.metadata ?? {};
  const shared = {
    base: getBaseUrl(),
    guildId: link.guildId,
    payLinkId: link.id,
    locale,
    asked: true,
    invoices: await buyerInvoicesFor(stripe, owner.stripeAccountId),
    metadata,
    expiresAt,
  };
  if (session.mode === "subscription") {
    return subscriptionCheckoutParams({
      ...shared,
      price: item.price.id,
      fee: Math.round(feePercentForUser(owner) * 100) / 100,
      customer: idOf(session.customer),
    });
  }
  const amount = item.price.unit_amount;
  return paymentCheckoutParams({
    ...shared,
    currency: item.price.currency,
    amount,
    name: item.description,
    fee: applicationFee(amount, feePercentForUser(owner)),
  });
}

/**
 * The Stripe address of an open pay link in the language the buyer picked. Stripe fixes the language of a page when
 * it is made, so another language is a new session with the same product, amount and metadata; the old one is closed
 * before the link moves to the new one, so only one of them can ever be paid.
 *
 * Returns { url }, or { gone: true } when the link can no longer be paid. Throws when Stripe or the database fails;
 * the link then still leads to a page that works, in the language it had.
 */
export async function payLinkInLanguage(id, locale, now = new Date()) {
  const link = await readLink(id);
  if (!isOpen(link, now) || !link.guildId || !link.sellerId) return { gone: true };
  const guild = await prisma.guild.findUnique({ where: { id: link.guildId }, select: { owner: { select: OWNER_SELECT } } });
  const owner = guild?.owner;
  if (!owner?.stripeAccountId || owner.id !== link.sellerId || owner.deletedAt || owner.deletionRequestedAt) return { gone: true };

  const stripe = getStripe();
  const options = { stripeAccount: owner.stripeAccountId, ...STRIPE_CALL };
  const session = await stripe.checkout.sessions.retrieve(link.sessionId, { expand: ["line_items"] }, options);
  // Closed for a replacement that never came, or that another tab is making right now: it is made (again) from here.
  const interrupted = session.status === "expired" && Boolean(session.metadata?.[REPLACED]);
  if (session.status !== "open" && !interrupted) return { gone: true };
  if (session.status === "open" && session.locale === stripeLocale(locale)) return { url: link.url };

  const soonest = Math.floor(now.getTime() / 1000) + SHORTEST_S;
  const expiresAt = Math.max(Number(session.expires_at) || 0, soonest);
  if (expiresAt * 1000 > link.createdAt.getTime() + LONGEST_MS + 60_000) return interrupted ? { gone: true } : { url: link.url };

  const params = await paramsInLanguage({ stripe, session, link, owner, locale, expiresAt });
  if (!params) return interrupted ? { gone: true } : { url: link.url };
  // A code held for this buyer has to stay held for as long as the new page can be paid.
  const longerMs = expiresAt * 1000 - link.expiresAt.getTime();
  if (link.codeId && longerMs > 0 && !(await holdCodeLonger(link, longerMs))) return { gone: true };

  const next = await stripe.checkout.sessions.create(params, options);
  try {
    if (!interrupted) {
      await stripe.checkout.sessions.update(session.id, { metadata: { [REPLACED]: "language" } }, options);
      const closed = await closeSession(stripe, session.id, options);
      if (closed !== "expired") {
        await closeSession(stripe, next.id, options);
        if (closed === "complete") return { gone: true };
        await stripe.checkout.sessions.update(session.id, { metadata: { [REPLACED]: "" } }, options);
        return { url: link.url };
      }
    }
    const moved = await prisma.payLink.updateMany({
      where: { id: link.id, sessionId: session.id, status: { in: OPEN } },
      data: { sessionId: next.id, url: next.url, expiresAt: new Date(next.expires_at * 1000) },
    });
    if (moved.count === 1) return { url: next.url };
  } catch (error) {
    await closeSession(stripe, next.id, options);
    throw error;
  }

  // Another tab moved the link first, or the product, the seller or a new /buy closed it meanwhile.
  await closeSession(stripe, next.id, options);
  const latest = await readLink(id);
  return isOpen(latest, now) && latest.sessionId !== session.id ? { url: latest.url } : { gone: true };
}

async function holdCodeLonger(link, ms) {
  const code = await prisma.productCode.findFirst({ where: { id: link.codeId, reservedBy: link.id, saleId: null }, select: { id: true, reservedUntil: true } });
  if (!code?.reservedUntil) return false;
  const held = await prisma.productCode.updateMany({
    where: { id: code.id, reservedBy: link.id, saleId: null },
    data: { reservedUntil: new Date(code.reservedUntil.getTime() + ms) },
  });
  return held.count === 1;
}
