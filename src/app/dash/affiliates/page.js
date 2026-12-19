import Link from "next/link";

import { prisma } from "@/lib/prisma";
import { can, requireWorkspace, workspaceSeller } from "@/lib/workspace";
import { getBaseUrl } from "@/lib/stripe";
import { balances, commissionMinor, minorToMajor, referralLink, referralStatus } from "@/lib/affiliates";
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

const MONEY_FIELDS = { amountMinor: true, refundedMinor: true, reversed: true, commissionPercent: true, currency: true, paidMinor: true };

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

function referralRow(referral) {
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
    status: referral.reversed ? "reversed" : referralStatus(referral),
  };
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
        referrals: { select: MONEY_FIELDS },
        payouts: { select: { currency: true, amountMinor: true } },
      },
    }),
    prisma.affiliateReferral.findMany({
      where: { sellerId: seller.id },
      orderBy: { createdAt: "desc" },
      take: 25,
      select: { id: true, createdAt: true, source: true, ...MONEY_FIELDS, affiliate: { select: { name: true } }, sale: { select: { itemName: true } } },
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
        seller: { select: { name: true } },
        referrals: { orderBy: { createdAt: "desc" }, select: { id: true, createdAt: true, source: true, ...MONEY_FIELDS, sale: { select: { itemName: true } } } },
        payouts: { orderBy: { createdAt: "desc" }, select: { id: true, currency: true, amountMinor: true, createdAt: true } },
      },
    }),
  ]);

  const destinations = await sellerDestinations([...new Set([seller.id, ...memberships.map((item) => item.sellerId)])]);
  const ownPlaces = destinations.get(seller.id) ?? [];

  const rows = affiliates.map((affiliate) => {
    const lines = balances(affiliate.referrals, affiliate.payouts);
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
      paid: toLines(lines, "paidMinor"),
      owed: lines.filter((line) => line.owedMinor > 0).map((line) => ({ currency: line.currency, amount: minorToMajor(line.owedMinor, line.currency) })),
      links: ownPlaces.map((place) => ({ label: place.label, url: referralLink(place.url, affiliate.code) })).filter((place) => place.url),
    };
  });

  const allReferrals = affiliates.flatMap((affiliate) => affiliate.referrals);
  const allPayouts = affiliates.flatMap((affiliate) => affiliate.payouts);
  const totals = balances(allReferrals, allPayouts);
  const owedNow = totals.filter((line) => line.owedMinor > 0).map((line) => ({ currency: line.currency, amount: minorToMajor(line.owedMinor, line.currency) }));
  const activeCount = affiliates.filter((affiliate) => affiliate.active).length;

  const programs = memberships.map((membership) => {
    const lines = balances(membership.referrals, membership.payouts);
    const places = destinations.get(membership.sellerId) ?? [];
    return {
      id: membership.id,
      seller: membership.seller?.name || places[0]?.label || null,
      code: membership.code,
      commissionPercent: Number(membership.commissionPercent),
      active: membership.active,
      sales: membership.referrals.length,
      earned: toLines(lines, "earnedMinor"),
      paid: toLines(lines, "paidMinor"),
      owed: lines.filter((line) => line.owedMinor > 0).map((line) => ({ currency: line.currency, amount: minorToMajor(line.owedMinor, line.currency) })),
      links: places.map((place) => ({ label: place.label, url: referralLink(place.url, membership.code) })).filter((place) => place.url),
      referrals: membership.referrals.slice(0, 20).map(referralRow),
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
        description={t("Partners who send you buyers through a link or a code. quickpay tracks their sales and commission after refunds. You pay them yourself and mark it here.")}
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
          {t("Payments go straight to your own Stripe account, so quickpay cannot move part of a sale to an affiliate. Pay them the way you agreed, then click \"Mark as paid\".")}
        </Notice>
      )}

      {affiliates.length > 0 && (
        <StatGrid label={t("Affiliate numbers")} columns={3}>
          <StatCard t={t} label={t("OWED NOW")} tone={owedNow.length ? "accent" : "default"} hint={t("Commission after refunds, minus what you marked as paid")}>
            <MoneyLines lines={owedNow} t={t} />
          </StatCard>
          <StatCard t={t} label={t("COMMISSION, ALL TIME")} hint={t("After refunds and lost disputes")}>
            <MoneyLines lines={toLines(totals, "earnedMinor")} t={t} />
          </StatCard>
          <StatCard t={t} label={t("REFERRED SALES")} hint={t.n(activeCount, "{count} active affiliate", "{count} active affiliates")}>
            {allReferrals.length}
          </StatCard>
        </StatGrid>
      )}

      {canManage && <AffiliateSetupHost places={ownPlaces} cookieDays={seller.affiliateCookieDays ?? 30} />}

      <AffiliatesPanel
        canManage={canManage}
        affiliates={rows}
        cookieDays={seller.affiliateCookieDays ?? 30}
        compact={compact}
        hasPlaces={ownPlaces.length > 0}
        recent={recent.map(referralRow)}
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
