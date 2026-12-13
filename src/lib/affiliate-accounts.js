import { prisma } from "@/lib/prisma";

export const AFFILIATE_SELECT = { id: true, name: true, email: true, userId: true, code: true, commissionPercent: true, active: true, createdAt: true };

export const affiliateView = ({ userId, ...affiliate }) => ({ ...affiliate, commissionPercent: Number(affiliate.commissionPercent), linked: Boolean(userId) });

// Links an affiliate to the quickpay account with that email, never to the seller themselves.
export async function accountFor(email, sellerId) {
  if (!email) return null;
  const user = await prisma.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" }, deletedAt: null, deletionRequestedAt: null },
    select: { id: true },
  });
  return user && user.id !== sellerId ? user.id : null;
}

// Someone who signs up after being added as an affiliate is linked the first time they open the page.
export async function claimAffiliateInvites(user) {
  if (!user?.email) return 0;
  const { count } = await prisma.affiliate.updateMany({
    where: { userId: null, email: String(user.email).toLowerCase(), sellerId: { not: user.id } },
    data: { userId: user.id },
  });
  return count;
}
