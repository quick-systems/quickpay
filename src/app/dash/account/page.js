import { requireUser } from "@/lib/session";
import DeleteAccount from "@/components/dash/DeleteAccount";
import AccountActions from "@/components/dash/AccountActions";
import PlanActions from "@/components/dash/PlanActions";
import { feePercentForUser, PRO_FEE_PERCENT, PRO_PRICE_MONTHLY } from "@/lib/fees";
import { getStripe, isStripeConfigured } from "@/lib/stripe";
import { confirmationPhrase, deletionBlockers } from "@/lib/account-deletion";
import { Badge } from "@/components/ui/controls";
import { PageHeader, linkButtonClass } from "@/components/dash/ui";

export const metadata = { title: "Account" };

const dayFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" });

export default async function AccountPage() {
  const user = await requireUser();
  const blockers = await deletionBlockers(user.id).catch(() => []);
  const quickshopUrl = process.env.NEXT_PUBLIC_QUICKSHOP_URL || "https://quickshop.kotelek.dev";
  const isPro = user.accountType === "PRO";
  const feePercent = feePercentForUser(user);
  const custom = user.feePercentOverride != null;

  let planNotice = null;
  if (isPro && user.stripeSubscriptionId && isStripeConfigured()) {
    try {
      const sub = await getStripe().subscriptions.retrieve(user.stripeSubscriptionId);
      if (sub.cancel_at_period_end) {
        const endTs = sub.cancel_at || sub.current_period_end || sub.items?.data?.[0]?.current_period_end;
        if (endTs) {
          planNotice = `Your Pro plan is set to cancel. It stays active until ${dayFormat.format(new Date(endTs * 1000))}.`;
        }
      }
    } catch {
      planNotice = null;
    }
  }

  const feeLine = custom
    ? `${feePercent}% per sale, a custom rate set for your account.`
    : isPro
      ? `${feePercent}% per sale while Pro is active.`
      : `${feePercent}% per sale. Pro lowers it to ${PRO_FEE_PERCENT}% for $${PRO_PRICE_MONTHLY} a month.`;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <PageHeader eyebrow="ACCOUNT" title={user.name || "Your account"} description={user.email} />

      <section aria-labelledby="plan-title" className="qp-dash-enter rounded-2xl border border-white/10 bg-[#0d0a12] p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="font-mono text-[10px] tracking-[0.3em] text-white/45">PLAN</p>
          <Badge tone={isPro ? "accent" : "neutral"}>{isPro ? "Pro" : "Basic"}</Badge>
        </div>
        <h2 id="plan-title" className="mt-3 text-lg font-bold text-white">
          {isPro ? "Pro plan" : "Basic plan"}
        </h2>
        <p className="mt-2 text-sm font-medium text-white/55">{feeLine}</p>
        {planNotice && (
          <p className="mt-4 rounded-xl border border-[#b66dff]/30 bg-[#b66dff]/10 px-4 py-3 text-sm font-medium text-[#e2c9ff]">
            {planNotice}
          </p>
        )}
        <PlanActions isPro={isPro} price={PRO_PRICE_MONTHLY} proFee={PRO_FEE_PERCENT} />

        <div className="mt-6 border-t border-white/5 pt-6">
          <p className="mb-3 text-sm font-bold text-white">Stripe and session</p>
          <AccountActions hasStripe={Boolean(user.stripeAccountId)} />
        </div>
      </section>

      <section aria-labelledby="data-title" className="qp-dash-enter rounded-2xl border border-white/10 bg-[#0d0a12] p-6 sm:p-8">
        <p className="font-mono text-[10px] tracking-[0.3em] text-white/45">YOUR DATA</p>
        <h2 id="data-title" className="mt-3 text-lg font-bold text-white">
          Download your data
        </h2>
        <p className="mt-2 text-sm font-medium text-white/55">
          Everything stored about your account on quickpay and quickshop as a JSON file: servers, websites, sales, shops,
          orders and purchases.
        </p>
        <a href="/api/account/export" download className={`mt-6 ${linkButtonClass}`}>
          Download data
        </a>
      </section>

      <DeleteAccount phrase={confirmationPhrase(user)} blockers={blockers} quickshopUrl={quickshopUrl} />
    </div>
  );
}
