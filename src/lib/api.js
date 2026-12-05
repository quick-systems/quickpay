import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";

export const ok = (data, init) => NextResponse.json({ error: false, ...data }, init);

export const fail = (message, status = 400) =>
  NextResponse.json({ error: true, message }, { status });

/** Confirms a shop belongs to the authenticated user before touching its data. */
export async function assertShopOwner(shopId, userId) {
  const shop = await prisma.shop.findFirst({
    where: { id: shopId, ownerId: userId },
    select: { id: true, currency: true, name: true },
  });
  return shop;
}
