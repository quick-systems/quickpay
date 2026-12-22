import { requireOwnWorkspace } from "@/lib/workspace";
import DeleteAccount from "@/components/dash/DeleteAccount";
import AccountActions from "@/components/dash/AccountActions";
import PlanActions, { CancelPlanButton } from "@/components/dash/PlanActions";
import BillingHistory from "@/components/dash/BillingHistory";
import { feePercentForUser, grantJson, planCatalog, planStatus, redundantSubscription } from "@/lib/plans";
import { subscriptionSummary } from "@/lib/plan-billing";
import { grantNoticeText, planCards, planLabelText } from "@/lib/plan-view";
import { getStripe, isStripeConfigured } from "@/lib/stripe";
import { confirmationPhrase, deletionBlockers, deletionWarnings } from "@/lib/account-deletion";
import { Badge } from "@/components/ui/controls";
import { PageHeader, Panel, linkButtonClass, textLinkClass } from "@/components/dash/ui";
import Link from "next/link";
import LanguageSwitch from "@/components/i18n/LanguageSwitch";
import { getT } from "@/lib/i18n-server";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Account") };
}

export default async function AccountPage() {
  const user = await requireOwnWorkspace();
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

  const redundant = redundantSubscription(status);
  let planNotice = null;
  let currency = null;
  let cancelAt = null;
  if (subscribed !== "BASIC" && user.stripeSubscriptionId && isStripeConfigured()) {
    const summary = await subscriptionSummary(getStripe(), user).catch(() => null);
    currency = summary?.currency ?? null;
    cancelAt = summary?.cancelAt ?? null;
    if (cancelAt && !redundant) {
      const vars = { plan: plans[subscribed].name, date: t.date(cancelAt, { dateStyle: "long", timeZone: "UTC" }) };
      planNotice = granted
        ? t("Your {plan} subscription is set to cancel. It stays active until {date}.", vars)
        : t("Your {plan} plan is set to cancel. It stays active until {date}.", vars);
    }
  }
  const grantLine = grantNoticeText({ ...status, cancelAt }, t);
  const cancelOffer = redundant && !cancelAt;

  const fee = t.percent(feePercent);
  const feeLine = custom
    ? t("{fee} per sale, a custom rate set for your account.", { fee })
    : paid
      ? feePercent === 0
        ? t("No platform fee while {plan} is active.", { plan: current.name })
        : t("{fee} per sale while {plan} is active.", { fee, plan: current.name })
      : plans.NETWORK.feePercent === 0
        ? t("{fee} per sale on Free. Pro lowers it to {pro} and Network removes it.", { fee, pro: t.percent(plans.PRO.feePercent) })
        : t("{fee} per sale on Free. Pro lowers it to {pro} and Network to {network}.", {
            fee,
            pro: t.percent(plans.PRO.feePercent),
            network: t.percent(plans.NETWORK.feePercent),
          });

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <PageHeader eyebrow={t("ACCOUNT")} title={user.name || t("Your account")} description={user.email ? <span className="break-all">{user.email}</span> : null} />

      <Panel
        id="plan"
        label={t("PLAN")}
        title={t("{plan} plan", { plan: current.name })}
        actions={
          <Badge tone={paid ? "accent" : "neutral"} dot={paid}>
            {planLabelText(status, t)}
          </Badge>
        }
        className="qp-dash-enter"
      >
        <p className="mt-2 text-sm font-medium text-white/55">{feeLine}</p>
        <p className="mt-1 text-sm">
          <Link href="/dash/usage" className={textLinkClass}>
            {t("See your usage and limits")}
          </Link>
        </p>
        {grantLine &&
          (cancelOffer ? (
            <div className="mt-4 flex flex-col gap-3 rounded-qp-control border border-qp-accent/30 bg-qp-accent-strong/10 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="min-w-0 text-sm font-medium text-qp-accent-text">{grantLine}</p>
              <CancelPlanButton />
            </div>
          ) : (
            <p className="mt-4 rounded-qp-control border border-qp-line bg-white/[0.04] px-4 py-3 text-sm font-medium text-white/70">{grantLine}</p>
          ))}
        {planNotice && (
          <p className="mt-4 rounded-qp-control border border-qp-accent/30 bg-qp-accent-strong/10 px-4 py-3 text-sm font-medium text-qp-accent-text">
            {planNotice}
          </p>
        )}
        <PlanActions
          plan={plan}
          subscribed={subscribed}
          grant={grantJson(grant)}
          granted={granted}
          currency={currency}
          cards={planCards(plans, t)}
          feeOverride={custom}
        />

        <div className="mt-6 border-t border-white/5 pt-6">
          <p className="mb-3 text-sm font-semibold text-white">{t("Stripe and session")}</p>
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
        label={t("YOUR DATA")}
        title={t("Download your data")}
        className="qp-dash-enter"
        description={t("Everything stored about your account on quickpay and quickshop as a JSON file: servers, websites, sales, shops, orders and purchases.")}
      >
        <a href="/api/account/export" download className={`mt-6 ${linkButtonClass}`}>
          {t("Download data")}
        </a>
      </Panel>

      <DeleteAccount phrase={confirmationPhrase(user)} blockers={blockers} warnings={warnings} quickshopUrl={quickshopUrl} />
    </div>
  );
}
