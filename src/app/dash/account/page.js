import { requireUser } from "@/lib/session";
import DeleteAccount from "@/components/dash/DeleteAccount";
import AccountActions from "@/components/dash/AccountActions";
import PlanActions from "@/components/dash/PlanActions";
import { PRO_FEE_PERCENT, FREE_FEE_PERCENT } from "@/lib/fees";
import { getStripe, isStripeConfigured } from "@/lib/stripe";

export const metadata = { title: "Account • quickpay" };

export default async function AccountPage() {
  const user = await requireUser();

  // If the subscription is set to cancel, tell the seller when Pro ends.
  let planNotice = null;
  if (user.accountType === "PRO" && user.stripeSubscriptionId && isStripeConfigured()) {
    try {
      const sub = await getStripe().subscriptions.retrieve(user.stripeSubscriptionId);
      if (sub.cancel_at_period_end) {
        // Newer Stripe API moved the period end onto the subscription item.
        const endTs = sub.cancel_at || sub.current_period_end || sub.items?.data?.[0]?.current_period_end;
        if (endTs) {
          planNotice = `Your Pro plan is set to cancel - it stays active until ${new Date(endTs * 1000).toLocaleDateString()}.`;
        }
      }
    } catch {
      // Stripe unreachable - just skip the notice.
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <div>
        <p className="font-mono text-xs tracking-[0.3em] text-[#b66dff]">ACCOUNT</p>
        <h1 className="mt-3 text-3xl font-black text-white">{user.name}</h1>
        <p className="mt-2 font-mono text-sm text-white/40">{user.email}</p>
      </div>

      <div className="rounded-2xl border border-white/10 bg-[#0d0a12] p-8">
        <p className="font-mono text-[10px] tracking-[0.3em] text-white/30">PLAN</p>
        <p className="mt-3 text-lg font-bold text-white">{user.accountType === "PRO" ? "Pro" : "Free"}</p>
        <p className="mt-2 text-sm font-medium text-white/40">
          {user.accountType === "PRO"
            ? `No platform fee - quickpay takes ${PRO_FEE_PERCENT}% on every sale.`
            : `${FREE_FEE_PERCENT}% per sale. Go Pro to remove the fee entirely.`}
        </p>
        {planNotice && (
          <p className="mt-3 rounded-xl border border-[#b66dff]/30 bg-[#b66dff]/10 px-4 py-3 text-sm font-medium text-[#d9bbff]">
            {planNotice}
          </p>
        )}
        <PlanActions isPro={user.accountType === "PRO"} />

        <div className="mt-6 border-t border-white/5 pt-6">
          <AccountActions hasStripe={Boolean(user.stripeAccountId)} />
        </div>
      </div>

      <div className="rounded-2xl border border-white/10 bg-[#0d0a12] p-8">
        <p className="font-mono text-[10px] tracking-[0.3em] text-white/30">YOUR DATA</p>
        <h2 className="mt-3 text-lg font-bold text-white">Download your data</h2>
        <p className="mt-2 text-sm font-medium text-white/40">
          Everything quickpay stores about you - your servers, websites and sales - as a JSON file.
        </p>
        <a
          href="/api/account/export"
          download
          className="mt-6 inline-flex cursor-pointer rounded-xl border border-white/10 bg-white/5 px-5 py-2.5 text-sm font-bold text-white/80 duration-200 hover:border-[#b66dff]/40 hover:text-white"
        >
          Download data
        </a>
      </div>

      <DeleteAccount />
    </div>
  );
}
