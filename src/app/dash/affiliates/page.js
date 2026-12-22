import Link from "next/link";

import { prisma } from "@/lib/prisma";
import { can, requireWorkspace, workspaceSeller } from "@/lib/workspace";
import { getBaseUrl } from "@/lib/stripe";
import { DEFAULT_HOLD_DAYS, balances, commissionMinor, commissionState, holdEndsAt, minorToMajor, paymentStatus, referralLink } from "@/lib/affiliates";
import { fraudSignals } from "@/lib/affiliate-fraud";
import { VISITS_TRACKED_SINCE } from "@/lib/affiliate-visits";
import { featureCheck } from "@/lib/plan-features";
import { claimAffiliateInvites } from "@/lib/affiliate-accounts";
import { productPageUrl } from "@/lib/product-pages";
import { websiteLabel } from "@/lib/website-name";
import AffiliatesPanel from "@/components/dash/AffiliatesPanel";
import AffiliateView from "@/components/dash/AffiliateView";
import AffiliateSetupHost from "@/components/dash/setup/AffiliateSetupHost";
import { Notice } from "@/components/ui/controls";
import { MoneyLines, PageHeader, StatCard, StatGrid, linkButtonClass } from "@/components/dash/ui";
import { getT } from "@/lib/i18n-server";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Affiliates") };
}

const MONEY_FIELDS = { createdAt: true, amountMinor: true, refundedMinor: true, reversed: true, flag: true, commissionPercent: true, currency: true, paidMinor: true };
// A referral whose sale has an open dispute stays pending until it closes.
const DISPUTE_FIELDS = { disputedAt: true, disputeClosedAt: true };
const MONEY_SELECT = { ...MONEY_FIELDS, sale: { select: DISPUTE_FIELDS } };

const owedLines = (lines) => lines.filter((line) => line.owedMinor > 0).map((line) => ({ currency: line.currency, amount: minorToMajor(line.owedMinor, line.currency) }));

const toLines = (list, key) =>
  list.filter((line) => line[key] !== 0).map((line) => ({ currency: line.currency, amount: minorToMajor(line[key], line.currency) }));

// Places a referral link can point at: the seller's own sites and published product pages.
async function sellerDestinations(sellerIds) {
  if (!sellerIds.length) return new Map();
  const base = getBaseUrl();
  const websites = await prisma.website.findMany({
    where: { ownerId: { in: sellerIds } },
    orderBy: { createdAt: "asc" },
    select: {
      ownerId: true,
      name: true,
      domain: true,
      linkOnly: true,
      buttons: { where: { pageEnabled: true, pageSlug: { not: null } }, orderBy: { createdAt: "asc" }, select: { name: true, pageSlug: true } },
    },
  });
  const map = new Map();
  for (const website of websites) {
    const list = map.get(website.ownerId) ?? [];
    if (!website.linkOnly && !website.domain.startsWith("deleted-")) list.push({ label: websiteLabel(website), url: website.domain });
    for (const button of website.buttons) list.push({ label: button.name, url: productPageUrl(base, button.pageSlug) });
    map.set(website.ownerId, list);
  }
  return map;
}

function referralRow(referral, hold) {
  return {
    id: referral.id,
    createdAt: referral.createdAt.toISOString(),
    affiliate: referral.affiliate?.name ?? null,
    product: referral.sale?.itemName ?? null,
    source: referral.source,
    currency: referral.currency,
    sale: minorToMajor(Math.max(0, referral.amountMinor - referral.refundedMinor), referral.currency),
    refunded: referral.refundedMinor > 0,
    commission: minorToMajor(commissionMinor(referral), referral.currency),
    state: commissionState(referral, hold),
    payment: paymentStatus(referral),
    flag: referral.flag ?? null,
    lostDispute: Boolean(referral.reversed),
    approvedFrom: holdEndsAt(referral, hold.holdDays).toISOString(),
  };
}

// Informational badges for the seller, never a penalty: high refunds, flagged sales, many visits per sale.
function signalsOf(affiliate) {
  const visits = affiliate.visits.reduce((sum, row) => sum + (Number(row.visits) || 0), 0);
  const trackedLinkSales = affiliate.referrals.filter((row) => row.source === "link" && row.createdAt.toISOString().slice(0, 10) >= VISITS_TRACKED_SINCE).length;
  const refunded = affiliate.referrals.filter((row) => row.reversed || row.amountMinor - row.refundedMinor <= 0).length;
  const flagged = affiliate.referrals.filter((row) => row.flag).length;
  return fraudSignals({ sales: affiliate.referrals.length, refunded, flagged, visits, linkSales: trackedLinkSales });
}

export default async function AffiliatesPage() {
  const workspace = await requireWorkspace("affiliates.view");
  // The program shown is the workspace seller's; the user's own affiliate memberships only in their own account.
  const seller = await workspaceSeller(workspace);
  const { user } = workspace;
  const t = await getT();
  if (workspace.own) await claimAffiliateInvites(user);
  const canManage = can(workspace.role, "affiliates.manage");
  const canExport = can(workspace.role, "sales.export");
  // The ledger functions read the clock themselves when no time is given.
  const hold = { holdDays: seller.affiliateHoldDays ?? DEFAULT_HOLD_DAYS };
  const plan = featureCheck(seller, "affiliates");

  const [affiliates, recent, payouts, memberships] = await Promise.all([
    prisma.affiliate.findMany({
      where: { sellerId: seller.id },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        email: true,
        userId: true,
        code: true,
        commissionPercent: true,
        active: true,
        referrals: { select: { ...MONEY_SELECT, source: true } },
        payouts: { select: { currency: true, amountMinor: true } },
        visits: { select: { visits: true } },
      },
    }),
    prisma.affiliateReferral.findMany({
      where: { sellerId: seller.id },
      orderBy: { createdAt: "desc" },
      take: 25,
      select: { id: true, source: true, ...MONEY_FIELDS, affiliate: { select: { name: true } }, sale: { select: { itemName: true, ...DISPUTE_FIELDS } } },
    }),
    prisma.affiliatePayout.findMany({
      where: { sellerId: seller.id },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { id: true, currency: true, amountMinor: true, note: true, createdAt: true, affiliate: { select: { name: true } } },
    }),
    prisma.affiliate.findMany({
      where: workspace.own ? { userId: user.id, seller: { deletedAt: null } } : { id: { in: [] } },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        code: true,
        commissionPercent: true,
        active: true,
        sellerId: true,
        seller: { select: { name: true, affiliateHoldDays: true } },
        referrals: { orderBy: { createdAt: "desc" }, select: { id: true, source: true, ...MONEY_FIELDS, sale: { select: { itemName: true, ...DISPUTE_FIELDS } } } },
        payouts: { orderBy: { createdAt: "desc" }, select: { id: true, currency: true, amountMinor: true, createdAt: true } },
      },
    }),
  ]);

  const destinations = await sellerDestinations([...new Set([seller.id, ...memberships.map((item) => item.sellerId)])]);
  const ownPlaces = destinations.get(seller.id) ?? [];

  const rows = affiliates.map((affiliate) => {
    const lines = balances(affiliate.referrals, affiliate.payouts, hold);
    return {
      id: affiliate.id,
      name: affiliate.name,
      email: affiliate.email,
      linked: Boolean(affiliate.userId),
      code: affiliate.code,
      commissionPercent: Number(affiliate.commissionPercent),
      active: affiliate.active,
      sales: affiliate.referrals.length,
      history: affiliate.referrals.length + affiliate.payouts.length,
      earned: toLines(lines, "earnedMinor"),
      pending: toLines(lines, "pendingMinor"),
      reversed: toLines(lines, "reversedMinor"),
      paid: toLines(lines, "paidMinor"),
      owed: owedLines(lines),
      flagged: lines.reduce((sum, line) => sum + line.flaggedCount, 0),
      signals: signalsOf(affiliate),
      links: ownPlaces.map((place) => ({ label: place.label, url: referralLink(place.url, affiliate.code) })).filter((place) => place.url),
    };
  });

  const allReferrals = affiliates.flatMap((affiliate) => affiliate.referrals);
  const allPayouts = affiliates.flatMap((affiliate) => affiliate.payouts);
  const totals = balances(allReferrals, allPayouts, hold);
  const owedNow = owedLines(totals);
  const activeCount = affiliates.filter((affiliate) => affiliate.active).length;

  const programs = memberships.map((membership) => {
    const programHold = { holdDays: membership.seller?.affiliateHoldDays ?? DEFAULT_HOLD_DAYS };
    const lines = balances(membership.referrals, membership.payouts, programHold);
    const places = destinations.get(membership.sellerId) ?? [];
    return {
      id: membership.id,
      seller: membership.seller?.name || places[0]?.label || null,
      code: membership.code,
      commissionPercent: Number(membership.commissionPercent),
      active: membership.active,
      sales: membership.referrals.length,
      holdDays: programHold.holdDays,
      earned: toLines(lines, "earnedMinor"),
      pending: toLines(lines, "pendingMinor"),
      reversed: toLines(lines, "reversedMinor"),
      paid: toLines(lines, "paidMinor"),
      owed: owedLines(lines),
      links: places.map((place) => ({ label: place.label, url: referralLink(place.url, membership.code) })).filter((place) => place.url),
      referrals: membership.referrals.slice(0, 20).map((referral) => referralRow(referral, programHold)),
      payouts: membership.payouts.slice(0, 10).map((payout) => ({
        id: payout.id,
        createdAt: payout.createdAt.toISOString(),
        currency: payout.currency,
        amount: minorToMajor(payout.amountMinor, payout.currency),
      })),
    };
  });

  const compact = programs.length > 0 && affiliates.length === 0;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow={t("AFFILIATES")}
        title={t("Affiliates")}
        description={t("Partners who send you buyers through a link or a code. quickpay tracks their sales and commission after refunds. You pay affiliates yourself; quickpay only keeps the ledger.")}
        actions={
          affiliates.length > 0 ? (
            <>
              <Link href="/dash/affiliates/reports" className={linkButtonClass}>
                {t("Reports")}
              </Link>
              {canExport && (
                <>
                  <a href="/api/affiliates/export" download className={linkButtonClass}>
                    {t("Export commissions")}
                  </a>
                  <a href="/api/affiliates/export?type=payouts" download className={linkButtonClass}>
                    {t("Export payouts")}
                  </a>
                </>
              )}
            </>
          ) : null
        }
      />

      {programs.length > 0 && <AffiliateView programs={programs} />}

      {!compact && (
        <Notice
          tone="accent"
          title={t("quickpay tracks commission, you pay it")}
          action={
            <Link href="/docs#affiliates" className={linkButtonClass}>
              {t("How it works")}
            </Link>
          }
        >
          {t("Payments go straight to your own Stripe account, so quickpay cannot move part of a sale to an affiliate. Pay them the way you agreed, then click \"Mark as paid\".")}{" "}
          {t.n(hold.holdDays, "Commission stays pending for {count} day after a sale, while refunds and disputes are still likely, then counts as approved.", "Commission stays pending for {count} days after a sale, while refunds and disputes are still likely, then counts as approved.")}
        </Notice>
      )}

      {affiliates.length > 0 && (
        <StatGrid label={t("Affiliate numbers")} columns={4}>
          <StatCard t={t} label={t("APPROVED, NOT PAID")} tone={owedNow.length ? "accent" : "default"} hint={t("Past the hold period, minus what you marked as paid")}>
            <MoneyLines lines={owedNow} t={t} />
          </StatCard>
          <StatCard t={t} label={t("PENDING")} hint={t.n(hold.holdDays, "Inside the {count} day hold, or disputed", "Inside the {count} day hold, or disputed")}>
            <MoneyLines lines={toLines(totals, "pendingMinor")} t={t} />
          </StatCard>
          <StatCard t={t} label={t("REVERSED")} hint={t("Refunds, lost disputes and flagged sales")}>
            <MoneyLines lines={toLines(totals, "reversedMinor")} t={t} />
          </StatCard>
          <StatCard t={t} label={t("REFERRED SALES")} hint={t.n(activeCount, "{count} active affiliate", "{count} active affiliates")}>
            {allReferrals.length}
          </StatCard>
        </StatGrid>
      )}

      {canManage && <AffiliateSetupHost places={ownPlaces} cookieDays={seller.affiliateCookieDays ?? 30} />}

      <AffiliatesPanel
        canManage={canManage}
        canAdd={plan.allowed}
        upgrade={plan.upgrade?.name ?? null}
        affiliates={rows}
        cookieDays={seller.affiliateCookieDays ?? 30}
        holdDays={hold.holdDays}
        compact={compact}
        hasPlaces={ownPlaces.length > 0}
        recent={recent.map((referral) => referralRow(referral, hold))}
        payouts={payouts.map((payout) => ({
          id: payout.id,
          createdAt: payout.createdAt.toISOString(),
          affiliate: payout.affiliate?.name ?? null,
          currency: payout.currency,
          amount: minorToMajor(payout.amountMinor, payout.currency),
          note: payout.note,
        }))}
      />
    </div>
  );
}
