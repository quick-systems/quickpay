import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";

export const ok = (data, init) => NextResponse.json({ error: false, ...data }, init);

export const fail = (message, status = 400) =>
  NextResponse.json({ error: true, message }, { status });

/**
 * Authenticates a game server using a credential from the seller's account.
 *
 * The legacy PHP took the credential straight from the query string and
 * interpolated it into SQL. Here it comes from a header, is matched with a
 * parameterised query, and the owner it belongs to is returned so a server can
 * only ever touch its own shops.
 */
export async function authenticatePlugin(request) {
  const header = request.headers.get("authorization") || "";
  const value = header.startsWith("Bearer ") ? header.slice(7).trim() : header.trim();

  if (!value) return { error: fail("Missing credential", 401) };

  const credential = await prisma.credential.findUnique({
    where: { value },
    select: { id: true, userId: true },
  });

  if (!credential) return { error: fail("Invalid credential", 401) };

  // Best-effort: knowing when a key was last used makes rotation safe.
  prisma.credential
    .update({ where: { id: credential.id }, data: { lastUsedAt: new Date() } })
    .catch(() => {});

  return { userId: credential.userId };
}

/** Confirms a shop belongs to the authenticated user before touching its data. */
export async function assertShopOwner(shopId, userId) {
  const shop = await prisma.shop.findFirst({
    where: { id: shopId, ownerId: userId },
    select: { id: true, currency: true, name: true },
  });
  return shop;
}
