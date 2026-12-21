import { prisma } from "@/lib/prisma";

export const AFFILIATE_SELECT = { id: true, name: true, email: true, userId: true, code: true, commissionPercent: true, active: true, createdAt: true };

export const affiliateView = ({ userId, ...affiliate }) => ({ ...affiliate, commissionPercent: Number(affiliate.commissionPercent), linked: Boolean(userId) });

// An affiliate is linked to an account only here, when the owner of the email opens their own "Affiliates" page.
// Adding or editing an affiliate never looks the email up, so a seller cannot learn whether an address has an
// account (or attach someone's account to their program) by typing it in.
export async function claimAffiliateInvites(user) {
  if (!user?.email) return 0;
  const { count } = await prisma.affiliate.updateMany({
    where: { userId: null, email: String(user.email).toLowerCase(), sellerId: { not: user.id } },
    data: { userId: user.id },
  });
  return count;
}
