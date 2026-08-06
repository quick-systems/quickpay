import { randomBytes } from "node:crypto";

import { prisma } from "@/lib/prisma";
import { getBaseUrl } from "@/lib/stripe";

/**
 * Short links that stand in for a Stripe hosted checkout URL.
 *
 * Discord rejects a link button whose URL is longer than 512 characters, and
 * Stripe's checkout URLs carry a long `#fid…` fragment that can pass it. The
 * bot is handed `${base}/pay/<id>` instead; /pay/[id] redirects to Stripe.
 *
 * The row also tracks how the checkout ended, which is how the bot learns to
 * update the buyer's message on a cancel or an expiry: neither writes a sale.
 */

/** Used when Stripe does not say when the session expires (it normally does). */
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Expired rows are kept this long past their expiry before being pruned, so the
 * bot still has them to read when it polls for checkouts that timed out.
 */
const PRUNE_GRACE_MS = 60 * 60 * 1000;

/**
 * 12 random bytes, base64url: 16 unguessable characters, safe in a path.
 *
 * Generated before the Stripe session exists, because the session's cancel_url
 * has to point back at this link for the cancel to be recorded.
 */
export const newPayLinkId = () => randomBytes(12).toString("base64url");

/**
 * Stores a checkout behind its short link and returns that link.
 *
 * A failure here must never cost a sale, so the raw Stripe URL is returned
 * instead — long, but the bot renders an inline link when a button will not
 * take it. The buyer simply gets no cancel or expiry update in that case.
 *
 * @param {object} checkout
 * @param {string} checkout.id        the pre-generated link id
 * @param {string} checkout.url       the Stripe hosted checkout URL
 * @param {string} checkout.sessionId Stripe's checkout session id
 * @param {number} [checkout.expiresAt] Stripe's `session.expires_at`, epoch seconds
 */
export async function createPayLink({
  id,
  url,
  sessionId,
  guildId,
  discordUserId,
  productName,
  expiresAt,
}) {
  const expiry = expiresAt ? new Date(expiresAt * 1000) : new Date(Date.now() + DEFAULT_TTL_MS);

  try {
    await prisma.payLink.create({
      data: {
        id,
        url,
        sessionId,
        guildId: guildId || null,
        discordUserId: discordUserId || null,
        productName: productName || null,
        expiresAt: expiry,
      },
      select: { id: true },
    });

    // Dead links are of no use to anyone once the bot has had its chance to
    // read them. Fire-and-forget: pruning must not hold up the buyer's link.
    prisma.payLink
      .deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - PRUNE_GRACE_MS) } } })
      .catch(() => {});

    return `${getBaseUrl()}/pay/${id}`;
  } catch (error) {
    console.error("could not store pay link:", error);
    return url;
  }
}

/**
 * Records how a checkout ended, if it has not ended already. Returns nothing:
 * every caller is a redirect or a webhook that must not fail over this.
 */
export async function markCheckout(where, status) {
  await prisma.payLink
    .updateMany({ where: { ...where, status: "PENDING" }, data: { status } })
    .catch((error) => console.error(`could not mark checkout ${status}:`, error));
}
