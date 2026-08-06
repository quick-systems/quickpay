import { randomBytes } from "node:crypto";

import { prisma } from "@/lib/prisma";
import { getBaseUrl } from "@/lib/stripe";

/**
 * Short links that stand in for a Stripe hosted checkout URL.
 *
 * Discord rejects a link button whose URL is longer than 512 characters, and
 * Stripe's checkout URLs carry a long `#fid…` fragment that can pass it. The
 * bot is handed `${base}/pay/<id>` instead; /pay/[id] redirects to Stripe.
 */

/** Used when Stripe does not say when the session expires (it normally does). */
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;

/** 12 random bytes, base64url: 16 unguessable characters, safe in a path. */
const newId = () => randomBytes(12).toString("base64url");

/**
 * Stores `url` behind a short link and returns that link.
 *
 * A failure here must never cost a sale, so the raw Stripe URL is returned
 * instead — long, but the bot renders an inline link when a button will not
 * take it.
 *
 * @param {string} url        the Stripe hosted checkout URL
 * @param {number} [expiresAt] Stripe's `session.expires_at`, in epoch seconds
 */
export async function createPayLink(url, expiresAt) {
  const expiry = expiresAt ? new Date(expiresAt * 1000) : new Date(Date.now() + DEFAULT_TTL_MS);

  try {
    const link = await prisma.payLink.create({
      data: { id: newId(), url, expiresAt: expiry },
      select: { id: true },
    });

    // Dead links are of no use to anyone once Stripe has expired the session.
    // Fire-and-forget: pruning must not hold up the buyer's link.
    prisma.payLink.deleteMany({ where: { expiresAt: { lt: new Date() } } }).catch(() => {});

    return `${getBaseUrl()}/pay/${link.id}`;
  } catch (error) {
    console.error("could not store pay link:", error);
    return url;
  }
}
