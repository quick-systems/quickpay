import { prisma } from "@/lib/prisma";
import { affiliateReport } from "@/lib/affiliate-report";
import { VISITS_TRACKED_SINCE } from "@/lib/affiliate-visits";
import { DEFAULT_HOLD_DAYS } from "@/lib/affiliates";

const REFERRAL_FIELDS = {
  affiliateId: true,
  createdAt: true,
  source: true,
  currency: true,
  amountMinor: true,
  refundedMinor: true,
  reversed: true,
  commissionPercent: true,
  flag: true,
  sale: { select: { disputedAt: true, disputeClosedAt: true } },
};

/** The start of a report covering the last `days` days. */
export const reportStart = (days, now = Date.now()) => new Date(now - days * 86_400_000);

/** The seller's affiliate report from `start` until now, for all affiliates or one. */
export async function loadAffiliateReport({ sellerId, start, affiliateId = null, db = prisma }) {
  const only = affiliateId ? { affiliateId } : {};
  const startDay = new Date(`${start.toISOString().slice(0, 10)}T00:00:00Z`);
  const [affiliates, referrals, payouts, visits, seller] = await Promise.all([
    db.affiliate.findMany({
      where: { sellerId, ...(affiliateId ? { id: affiliateId } : {}) },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, code: true, active: true, commissionPercent: true },
    }),
    db.affiliateReferral.findMany({ where: { sellerId, ...only, createdAt: { gte: start } }, orderBy: { createdAt: "asc" }, select: REFERRAL_FIELDS }),
    db.affiliatePayout.findMany({ where: { sellerId, ...only, createdAt: { gte: start } }, select: { affiliateId: true, currency: true, amountMinor: true } }),
    db.affiliateVisit.findMany({ where: { sellerId, ...only, day: { gte: startDay } }, select: { affiliateId: true, day: true, visits: true } }),
    db.user.findUnique({ where: { id: sellerId }, select: { affiliateHoldDays: true } }),
  ]);
  const holdDays = seller?.affiliateHoldDays ?? DEFAULT_HOLD_DAYS;
  return {
    affiliates,
    referrals,
    report: affiliateReport({ affiliates, referrals, payouts, visits, trackedSince: VISITS_TRACKED_SINCE, holdDays }),
    holdDays,
    trackedSince: VISITS_TRACKED_SINCE,
    partlyTracked: start.toISOString().slice(0, 10) < VISITS_TRACKED_SINCE,
  };
}
