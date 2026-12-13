import { requireUser } from "@/lib/session";
import DeleteAccount from "@/components/dash/DeleteAccount";
import AccountActions from "@/components/dash/AccountActions";
import PlanActions from "@/components/dash/PlanActions";
import BillingHistory from "@/components/dash/BillingHistory";
import { feePercentForUser, formatPercent, grantJson, grantNotice, planCatalog, planLabel, planStatus } from "@/lib/plans";
import { subscriptionSummary } from "@/lib/plan-billing";
import { planCards } from "@/lib/plan-view";
import { getStripe, isStripeConfigured } from "@/lib/stripe";
import { confirmationPhrase, deletionBlockers, deletionWarnings } from "@/lib/account-deletion";
import { Badge } from "@/components/ui/controls";
import { PageHeader, Panel, linkButtonClass } from "@/components/dash/ui";
import LanguageSwitch from "@/components/i18n/LanguageSwitch";
import { getT } from "@/lib/i18n-server";

export const metadata = { title: "Account" };

const dayFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" });

export default async function AccountPage() {
  const user = await requireUser();
  const t = await getT();
  const blockers = await deletionBlockers(user.id).catch(() => []);
  const warnings = await deletionWarnings(user.id).catch(() => []);
  const quickshopUrl = process.env.NEXT_PUBLIC_QUICKSHOP_URL || "https://quickshop.kotelek.dev";
  const plans = planCatalog();
  const status = planStatus(user);
  const { plan, subscribed, grant, granted } = status;
  const current = plans[plan];
  const paid = plan !== "BASIC";
  const feePercent = feePercentForUser(user);
  const custom = user.feePercentOverride != null;

  let planNotice = null;
  let currency = null;
  if (subscribed !== "BASIC" && user.stripeSubscriptionId && isStripeConfigured()) {
    const summary = await subscriptionSummary(getStripe(), user).catch(() => null);
    currency = summary?.currency ?? null;
    if (summary?.cancelAt) {
      planNotice = `Your ${plans[subscribed].name} ${granted ? "subscription" : "plan"} is set to cancel. It stays active until ${dayFormat.format(new Date(summary.cancelAt))}.`;
    }
  }
  const grantLine = grantNotice(status);

  const feeLine = custom
    ? `${formatPercent(feePercent)} per sale, a custom rate set for your account.`
    : paid
      ? feePercent === 0
        ? `No platform fee while ${current.name} is active.`
        : `${formatPercent(feePercent)} per sale while ${current.name} is active.`
      : `${formatPercent(feePercent)} per sale on Free. Pro lowers it to ${formatPercent(plans.PRO.feePercent)}${
          plans.NETWORK.feePercent === 0 ? " and Network removes it." : ` and Network to ${formatPercent(plans.NETWORK.feePercent)}.`
        }`;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <PageHeader eyebrow="ACCOUNT" title={user.name || "Your account"} description={user.email ? <span className="break-all">{user.email}</span> : null} />

      <Panel
        id="plan"
        label="PLAN"
        title={`${current.name} plan`}
        actions={
          <Badge tone={paid ? "accent" : "neutral"} dot={paid}>
            {planLabel(status)}
          </Badge>
        }
        className="qp-dash-enter"
      >
        <p className="mt-2 text-sm font-medium text-white/55">{feeLine}</p>
        {grantLine && (
          <p className="mt-4 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm font-medium text-white/70">{grantLine}</p>
        )}
        {planNotice && (
          <p className="mt-4 rounded-xl border border-[#b66dff]/30 bg-[#611aa8]/10 px-4 py-3 text-sm font-medium text-[#e2c9ff]">
            {planNotice}
          </p>
        )}
        <PlanActions
          plan={plan}
          subscribed={subscribed}
          grant={grantJson(grant)}
          currency={currency}
          cards={planCards(plans)}
          feeOverride={custom}
        />

        <div className="mt-6 border-t border-white/5 pt-6">
          <p className="mb-3 text-sm font-bold text-white">Stripe and session</p>
          <AccountActions hasStripe={Boolean(user.stripeAccountId)} />
        </div>
      </Panel>

      <BillingHistory />

      <Panel
        id="language"
        label={t("LANGUAGE")}
        title={t("Dashboard language")}
        className="qp-dash-enter"
        description={t("The language of your quickpay dashboard. Buyers still see each server and website in the language you set for it.")}
      >
        <LanguageSwitch value={t.lang} label={t("Dashboard language")} className="mt-6" />
      </Panel>

      <Panel
        id="data"
        label="YOUR DATA"
        title="Download your data"
        className="qp-dash-enter"
        description="Everything stored about your account on quickpay and quickshop as a JSON file: servers, websites, sales, shops, orders and purchases."
      >
        <a href="/api/account/export" download className={`mt-6 ${linkButtonClass}`}>
          Download data
        </a>
      </Panel>

      <DeleteAccount phrase={confirmationPhrase(user)} blockers={blockers} warnings={warnings} quickshopUrl={quickshopUrl} />
    </div>
  );
}
