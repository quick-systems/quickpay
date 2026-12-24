import Link from "next/link";

import { prisma } from "@/lib/prisma";
import { requireOwnWorkspace } from "@/lib/workspace";
import { getT } from "@/lib/i18n-server";
import { msg } from "@/lib/i18n";
import { planUsage } from "@/lib/plan-usage";
import { QUICKPAY_FEATURES } from "@/lib/plan-features";
import { feePercentForUser, planCatalog, planForFeature } from "@/lib/plans";
import { planLabelText } from "@/lib/plan-view";
import { Badge } from "@/components/ui/controls";
import { CheckIcon, PageHeader, Panel, linkButtonClass, primaryLinkClass } from "@/components/dash/ui";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Plan and usage") };
}

const RESOURCE_LABELS = {
  discordServers: msg("Discord servers"),
  websites: msg("Websites"),
  activeProducts: msg("Active products"),
  teamMembers: msg("Team members"),
};

const RESOURCE_HINTS = {
  discordServers: msg("Servers whose payments go to your Stripe account."),
  websites: msg("Websites and product page shops you added."),
  activeProducts: msg("Switched on website products, Discord products and role subscriptions. Switched off products do not count."),
  teamMembers: msg("People besides you with access to your workspace."),
};

function Meter({ row, t }) {
  const unlimited = row.limit == null;
  const share = unlimited ? 0 : Math.min(100, Math.round((row.used / Math.max(1, row.enforced)) * 100));
  const tone = row.over ? "bg-amber-300" : row.full ? "bg-amber-300/80" : "bg-qp-accent";
  return (
    <li className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-qp-text">{t(RESOURCE_LABELS[row.key])}</p>
          <p className="mt-0.5 text-qp-hint text-qp-text-3">{t(RESOURCE_HINTS[row.key])}</p>
        </div>
        <p className="shrink-0 text-sm font-semibold tabular-nums text-qp-text">
          {unlimited
            ? t("{used} used", { used: t.number(row.used) })
            : t("{used} of {limit}", { used: t.number(row.used), limit: t.number(row.enforced) })}
        </p>
      </div>
      {!unlimited && (
        <div
          className="h-1.5 w-full overflow-hidden rounded-full bg-white/10"
          role="meter"
          aria-valuemin={0}
          aria-valuemax={row.enforced}
          aria-valuenow={Math.min(row.used, row.enforced)}
          aria-label={t(RESOURCE_LABELS[row.key])}
        >
          <div className={`h-full rounded-full ${tone}`} style={{ width: `${share}%` }} />
        </div>
      )}
      {row.over && (
        <p className="text-qp-hint font-medium text-amber-200/90">
          {t("You have more than your plan includes. Everything you already have keeps working; adding more needs a bigger plan.")}
        </p>
      )}
      {!row.over && row.full && row.upgrade && (
        <p className="text-qp-hint font-medium text-amber-200/90">{t("Limit reached. {plan} allows more.", { plan: row.upgrade.name })}</p>
      )}
    </li>
  );
}

export default async function UsagePage() {
  const user = await requireOwnWorkspace();
  const t = await getT();
  const usage = await planUsage(prisma, user);
  const catalog = planCatalog();
  const fee = feePercentForUser(user);
  const paidTop = usage.plan.id === "NETWORK";
  const capped = usage.resources.filter((row) => row.limit == null);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("Plan and usage")}
        description={t("Limits only stop new things: nothing you already have is switched off.")}
        actions={
          !paidTop && (
            <Link href="/dash/account#plan" className={primaryLinkClass}>
              {t("Compare plans")}
            </Link>
          )
        }
      />

      <Panel
        id="current-plan"
        title={t("{plan} plan", { plan: usage.plan.name })}
        actions={
          <Badge tone={usage.plan.id === "BASIC" ? "neutral" : "accent"} dot={usage.plan.id !== "BASIC"}>
            {planLabelText(usage.status, t)}
          </Badge>
        }
        className="qp-dash-enter"
      >
        <dl className="mt-4 grid grid-cols-1 gap-4 text-sm sm:grid-cols-3">
          {[
            [t("Platform fee"), fee === 0 ? t("None") : t("{fee} per sale", { fee: t.percent(fee) })],
            [t("Sales charts"), t.n(usage.plan.analyticsDays, "{count} day", "{count} days")],
            [t("Webhook history"), t.n(usage.extras.webhookHistoryDays, "{count} day", "{count} days")],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-qp-text-2">{label}</dt>
              <dd className="mt-0.5 font-semibold text-qp-text">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-qp-hint text-qp-text-3">
          {t("Stripe's own processing fees are separate and are charged by Stripe on every plan.")}
        </p>
      </Panel>

      <Panel
        id="usage"
        title={t("Usage")}
        description={
          capped.length > 0 &&
          t("Where there is no limit, a fair-use cap stops abuse: {caps}.", {
            caps: capped.map((row) => `${t(RESOURCE_LABELS[row.key])} ${t.number(row.enforced)}`).join(", "),
          })
        }
        className="qp-dash-enter"
      >
        <ul className="mt-5 divide-y divide-white/[0.06]">
          {usage.resources.map((row) => (
            <Meter key={row.key} row={row} t={t} />
          ))}
        </ul>
      </Panel>

      <Panel
        id="features"
        title={t("What your plan unlocks")}
        description={t("Payments, refunds, disputes, delivery and security work the same on every plan.")}
        className="qp-dash-enter"
      >
        <ul className="mt-3 flex flex-col divide-y divide-white/[0.06]">
          {QUICKPAY_FEATURES.map((feature) => {
            const on = usage.features[feature.key] === true;
            const from = planForFeature(feature.key);
            return (
              <li key={feature.key} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-qp-text">{t(feature.title)}</p>
                  <p className="mt-0.5 text-sm text-qp-text-2">{t(feature.detail)}</p>
                </div>
                <div className="shrink-0">
                  {on ? (
                    <Badge tone="accent">
                      <CheckIcon className="mr-1 h-3 w-3" />
                      {t("Included")}
                    </Badge>
                  ) : (
                    <Badge tone="neutral">{t("With {plan}", { plan: catalog[from]?.name ?? "" })}</Badge>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        {!paidTop && (
          <Link href="/#pricing" className={`mt-4 ${linkButtonClass}`}>
            {t("Full comparison")}
          </Link>
        )}
      </Panel>
    </div>
  );
}
