import Link from "next/link";

import { prisma } from "@/lib/prisma";
import { can, requireWorkspace, workspaceSeller } from "@/lib/workspace";
import { getT } from "@/lib/i18n-server";
import { planCatalog, planOf } from "@/lib/plans";
import { trendBuckets, trendRange } from "@/lib/dash-stats";
import { minorToMajor } from "@/lib/affiliates";
import { commissionSeries } from "@/lib/affiliate-report";
import { loadAffiliateReport, reportStart } from "@/lib/affiliate-report-data";
import { DailyBars, Empty, MoneyLines, PageHeader, StatCard, StatGrid, linkButtonClass, panelClass } from "@/components/dash/ui";
import RangeSwitch from "@/components/dash/RangeSwitch";
import { inputClass } from "@/components/ui/styles";
import { SignalBadges } from "@/components/dash/AffiliatesPanel";

export const dynamic = "force-dynamic";

const percent = (value, t) => (value === null ? t("Not tracked") : `${(value * 100).toFixed(value < 0.1 ? 1 : 0)}%`);

export default async function AffiliateReportsPage({ searchParams }) {
  const workspace = await requireWorkspace("affiliates.view");
  const seller = await workspaceSeller(workspace);
  const t = await getT();
  const query = (await searchParams) ?? {};
  // The same plan window as the sales chart: 30 days on Free, 90 on Pro, 365 on Network.
  const { days, ranges } = trendRange(query.range, planCatalog()[planOf(seller)].analyticsDays);
  const start = reportStart(days);
  const affiliateId = typeof query.affiliate === "string" && query.affiliate ? query.affiliate : null;

  const { affiliates, referrals, report, trackedSince, partlyTracked } = await loadAffiliateReport({ sellerId: workspace.sellerId, start, affiliateId });
  const everyone = affiliateId
    ? await prisma.affiliate.findMany({ where: { sellerId: workspace.sellerId }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, code: true } })
    : affiliates;
  const chosen = affiliateId ? affiliates[0] ?? null : null;
  const totals = report.totals;
  const primary = totals.money[0]?.currency ?? null;
  const bars = primary ? trendBuckets(commissionSeries(referrals, primary, minorToMajor), { days, currency: primary }) : [];
  const lines = (key) => totals.money.filter((line) => line[key] !== 0).map((line) => ({ currency: line.currency, amount: minorToMajor(line[key], line.currency) }));
  const href = (next) => {
    const params = new URLSearchParams();
    const range = next.range ?? days;
    if (range !== 30) params.set("range", String(range));
    const who = next.affiliate === undefined ? affiliateId : next.affiliate;
    if (who) params.set("affiliate", who);
    const text = params.toString();
    return `/dash/affiliates/reports${text ? `?${text}` : ""}`;
  };
  const csv = `/api/affiliates/report?range=${days}${affiliateId ? `&affiliate=${encodeURIComponent(affiliateId)}` : ""}`;
  const trackedLabel = t.date(`${trackedSince}T00:00:00Z`, { dateStyle: "medium", timeZone: "UTC" });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={chosen ? t("Report for {name}", { name: chosen.name }) : t("Affiliate report")}
        back={{ href: "/dash/affiliates", label: t("Affiliates") }}
        description={t("Sales paid through an affiliate's link or code in the last {days} days.", { days })}
        actions={
          can(workspace, "sales.export") && (
            <a href={csv} download className={linkButtonClass}>
              {t("Export report")}
            </a>
          )
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <RangeSwitch range={days} ranges={ranges} hrefFor={(option) => href({ range: option })} t={t} />
        {everyone.length > 1 && (
          <form action="/dash/affiliates/reports" className="flex flex-wrap items-center gap-2">
            {days !== 30 && <input type="hidden" name="range" value={days} />}
            <label htmlFor="report-affiliate" className="text-sm text-qp-text-2">
              {t("Affiliate")}
            </label>
            <select id="report-affiliate" name="affiliate" defaultValue={affiliateId ?? ""} className={`${inputClass} w-auto! max-w-full`}>
              <option value="">{t("All affiliates")}</option>
              {everyone.map((affiliate) => (
                <option key={affiliate.id} value={affiliate.id}>
                  {affiliate.name} ({affiliate.code})
                </option>
              ))}
            </select>
            <button type="submit" className={linkButtonClass}>
              {t("Show")}
            </button>
          </form>
        )}
      </div>

      {everyone.length === 0 ? (
        <Empty title={t("No affiliates yet")}>{t("Add an affiliate and share their link or code. Their sales show up here.")}</Empty>
      ) : (
        <>
          <StatGrid label={t("Affiliate totals")} columns={4}>
            <StatCard t={t} label={t("Link visits (tracked)")} hint={partlyTracked ? t("Counted since {date}", { date: trackedLabel }) : t("One per visitor per day")}>
              {totals.visits}
            </StatCard>
            <StatCard t={t} label={t("Referred sales")} hint={t("{link} by link, {code} by code", { link: totals.linkSales, code: totals.codeSales })}>
              {totals.sales}
            </StatCard>
            <StatCard t={t} label={t("Link conversion")} hint={t("Link sales divided by tracked link visits")}>
              {percent(totals.conversion, t)}
            </StatCard>
            <StatCard t={t} label={t("Commission earned")} hint={t("Confirmed: after refunds and lost disputes")}>
              <MoneyLines lines={lines("commissionMinor")} t={t} />
            </StatCard>
          </StatGrid>

          <StatGrid label={t("Commission by state")} columns={3}>
            <StatCard t={t} label={t("commission::Pending")} hint={t("Inside the hold period, or disputed")}>
              <MoneyLines lines={lines("pendingMinor")} t={t} />
            </StatCard>
            <StatCard t={t} label={t("commission::Approved")} hint={t("Past the hold period and not reversed")}>
              <MoneyLines lines={lines("approvedMinor")} t={t} />
            </StatCard>
            <StatCard t={t} label={t("commission::Reversed")} hint={t("Refunds, lost disputes and flagged sales")}>
              <MoneyLines lines={lines("reversedMinor")} t={t} />
            </StatCard>
          </StatGrid>

          <StatGrid label={t("Money")} columns={3}>
            <StatCard t={t} label={t("Attributed sales")} hint={t("What buyers paid, before refunds")}>
              <MoneyLines lines={lines("grossMinor")} t={t} />
            </StatCard>
            <StatCard t={t} label={t("After refunds")} hint={t("What you kept from those sales")}>
              <MoneyLines lines={lines("netMinor")} t={t} />
            </StatCard>
            <StatCard t={t} label={t("Payouts recorded")} hint={t("What you marked as paid in this period")}>
              <MoneyLines lines={lines("payoutsMinor")} t={t} />
            </StatCard>
          </StatGrid>

          {bars.length > 0 && (
            <section aria-labelledby="commission-chart" className={`${panelClass} p-4 sm:p-6`}>
              <h2 id="commission-chart" className="mb-4 text-base font-semibold text-qp-text">
                {t("Commission earned over time ({currency})", { currency: primary })}
              </h2>
              <DailyBars days={bars} currency={primary} label={t("Commission earned per day")} t={t} />
            </section>
          )}

          <section aria-labelledby="per-affiliate" className={`${panelClass} overflow-x-auto`}>
            <h2 id="per-affiliate" className="px-4 pb-2 pt-4 text-base font-semibold text-qp-text sm:px-5">
              {t("Per affiliate")}
            </h2>
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="text-qp-hint text-qp-text-3">
                <tr>
                  <th scope="col" className="px-4 py-2 font-medium sm:px-5">{t("Affiliate")}</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">{t("Visits")}</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">{t("Sales")}</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">{t("Conversion")}</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">{t("After refunds")}</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">{t("Commission")}</th>
                  <th scope="col" className="px-4 py-2 text-right font-medium sm:px-5">{t("Payouts")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] border-t border-white/[0.06] text-qp-text">
                {report.rows.map((entry) => {
                  const money = (key) => entry.money.filter((line) => line[key] !== 0).map((line) => t.money(minorToMajor(line[key], line.currency), line.currency)).join(", ") || "-";
                  return (
                    <tr key={entry.affiliate.id}>
                      <td className="px-4 py-2.5 sm:px-5">
                        <Link href={href({ affiliate: entry.affiliate.id })} className="font-medium text-qp-text hover:underline">
                          {entry.affiliate.name}
                        </Link>
                        <span className="ml-2 font-mono text-qp-hint text-qp-text-3">{entry.affiliate.code}</span>
                        {entry.signals.length > 0 && (
                          <span className="mt-1 flex flex-wrap gap-1">
                            <SignalBadges signals={entry.signals} />
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{entry.visits}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{entry.sales}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{percent(entry.conversion, t)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{money("netMinor")}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{money("commissionMinor")}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums sm:px-5">{money("payoutsMinor")}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>

          <p className="text-qp-hint text-qp-text-3">
            {t("You pay affiliates yourself; quickpay only keeps the ledger.")}{" "}
            {t("Link visits are counted from {date}, once per visitor network per affiliate per day, and no addresses are stored. Code sales have no visits, so conversion uses link sales only. Earlier periods show no visits rather than estimates.", { date: trackedLabel })}
          </p>
        </>
      )}
    </div>
  );
}
