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
    <div className="flex flex-col gap-2 rounded-qp-control border border-qp-line bg-white/[0.03] p-4">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-semibold text-white">{t(RESOURCE_LABELS[row.key])}</p>
        <p className="shrink-0 text-sm tabular-nums text-white/70">
          {unlimited
            ? t("{used} of unlimited", { used: t.number(row.used) })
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
      <p className="text-xs text-white/45">
        {unlimited
          ? t("Unlimited, with a fair-use cap of {cap} to stop abuse.", { cap: t.number(row.enforced) })
          : t(RESOURCE_HINTS[row.key])}
      </p>
      {row.over && (
        <p className="text-xs font-medium text-amber-200/90">
          {t("You have more than your plan includes. Everything you already have keeps working; adding more needs a bigger plan.")}
        </p>
      )}
      {!row.over && row.full && row.upgrade && (
        <p className="text-xs font-medium text-amber-200/90">{t("Limit reached. {plan} allows more.", { plan: row.upgrade.name })}</p>
      )}
    </div>
  );
}

export default async function UsagePage() {
  const user = await requireOwnWorkspace();
  const t = await getT();
  const usage = await planUsage(prisma, user);
  const catalog = planCatalog();
  const fee = feePercentForUser(user);
  const paidTop = usage.plan.id === "NETWORK";

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <PageHeader
        title={t("Plan and usage")}
        description={t("What your plan includes, how much of it you use, and what a bigger plan adds. Limits only stop new things: nothing you already have is switched off.")}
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
        label={t("PLAN")}
        title={t("{plan} plan", { plan: usage.plan.name })}
        actions={
          <Badge tone={usage.plan.id === "BASIC" ? "neutral" : "accent"} dot={usage.plan.id !== "BASIC"}>
            {planLabelText(usage.status, t)}
          </Badge>
        }
        className="qp-dash-enter"
      >
        <dl className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
          <div className="rounded-qp-control border border-qp-line bg-white/[0.03] p-3">
            <dt className="text-white/45">{t("Platform fee")}</dt>
            <dd className="mt-1 font-semibold text-white">{fee === 0 ? t("None") : t("{fee} per sale", { fee: t.percent(fee) })}</dd>
          </div>
          <div className="rounded-qp-control border border-qp-line bg-white/[0.03] p-3">
            <dt className="text-white/45">{t("Sales charts")}</dt>
            <dd className="mt-1 font-semibold text-white">{t.n(usage.plan.analyticsDays, "{count} day", "{count} days")}</dd>
          </div>
          <div className="rounded-qp-control border border-qp-line bg-white/[0.03] p-3">
            <dt className="text-white/45">{t("Webhook history")}</dt>
            <dd className="mt-1 font-semibold text-white">{t.n(usage.extras.webhookHistoryDays, "{count} day", "{count} days")}</dd>
          </div>
        </dl>
        <p className="mt-3 text-xs text-white/45">
          {t("Stripe's own processing fees are separate and are charged by Stripe on every plan.")}
        </p>
      </Panel>

      <Panel id="usage" label={t("USAGE")} title={t("Resources")} className="qp-dash-enter">
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {usage.resources.map((row) => (
            <Meter key={row.key} row={row} t={t} />
          ))}
        </div>
      </Panel>

      <Panel
        id="features"
        label={t("FEATURES")}
        title={t("What your plan unlocks")}
        description={t("Payments, refunds, disputes, delivery and security work the same on every plan.")}
        className="qp-dash-enter"
      >
        <ul className="mt-4 flex flex-col divide-y divide-white/5">
          {QUICKPAY_FEATURES.map((feature) => {
            const on = usage.features[feature.key] === true;
            const from = planForFeature(feature.key);
            return (
              <li key={feature.key} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white">{t(feature.title)}</p>
                  <p className="text-xs text-white/50">{t(feature.detail)}</p>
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
          <div className="mt-5 flex flex-wrap gap-2">
            <Link href="/dash/account#plan" className={primaryLinkClass}>
              {t("See plans and upgrade")}
            </Link>
            <Link href="/#pricing" className={linkButtonClass}>
              {t("Full comparison")}
            </Link>
          </div>
        )}
      </Panel>
    </div>
  );
}
