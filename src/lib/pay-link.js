import { randomBytes } from "node:crypto";

import { prisma } from "@/lib/prisma";
import { getBaseUrl } from "@/lib/stripe";

/** Used when Stripe does not say when the session expires (it normally does). */
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;

const PRUNE_GRACE_MS = 60 * 60 * 1000;

export const newPayLinkId = () => randomBytes(12).toString("base64url");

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

    prisma.payLink
      .deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - PRUNE_GRACE_MS) } } })
      .catch(() => {});

    return `${getBaseUrl()}/pay/${id}`;
  } catch (error) {
    console.error("could not store pay link:", error);
    return url;
  }
}

export async function markCheckout(where, status) {
  await prisma.payLink
    .updateMany({ where: { ...where, status: "PENDING" }, data: { status } })
    .catch((error) => console.error(`could not mark checkout ${status}:`, error));
}
