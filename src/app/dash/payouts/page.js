import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { feePercentForUser, PRO_FEE_PERCENT, PRO_PRICE_MONTHLY, PRO_BREAK_EVEN } from "@/lib/fees";
import PayoutsPanel from "@/components/dash/PayoutsPanel";

export default async function PayoutsPage() {
  const user = await requireUser();

  const withdrawals = await prisma.withdrawal.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: 10,
    select: { id: true, amount: true, status: true, createdAt: true },
  });

  const feePercent = feePercentForUser(user);
  const isPro = user.accountType === "PRO";

  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className="font-mono text-xs tracking-[0.3em] text-[#b66dff]">PAYOUTS</p>
        <h1 className="mt-3 text-3xl font-black text-white">Getting paid</h1>
      </div>

      <PayoutsPanel />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-[#0d0a12] p-6">
          <p className="font-mono text-[10px] tracking-[0.3em] text-white/30">YOUR FEE</p>
          <p className="mt-4 text-3xl font-black text-white">{feePercent}%</p>
          <p className="mt-3 text-xs font-medium text-white/30">
            Per sale, on top of Stripe&rsquo;s own processing fee
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0d0a12] p-6">
          <p className="font-mono text-[10px] tracking-[0.3em] text-white/30">PLAN</p>
          <p className="mt-4 text-3xl font-black text-white">{isPro ? "Pro" : "Free"}</p>
          <p className="mt-3 text-xs font-medium text-white/30">
            {isPro
              ? `${PRO_FEE_PERCENT}% per sale`
              : `Pro is $${PRO_PRICE_MONTHLY}/mo at ${PRO_FEE_PERCENT}%, worth it above $${PRO_BREAK_EVEN.toFixed(0)} a month`}
          </p>
        </div>
      </div>

      {withdrawals.length > 0 && (
        <div className="rounded-2xl border border-white/10 bg-[#0d0a12] p-8">
          <h2 className="text-xl font-bold text-white">Earlier payouts</h2>
          <p className="mt-2 text-sm font-medium text-white/50">
            Requested before Stripe started paying you directly.
          </p>

          <div className="mt-6 grid gap-2">
            {withdrawals.map((withdrawal) => (
              <div
                key={withdrawal.id}
                className="flex items-center justify-between gap-4 rounded-xl border border-white/10 bg-white/5 p-4"
              >
                <span className="font-mono text-xs text-white/40">
                  {withdrawal.createdAt.toISOString().slice(0, 10)}
                </span>
                <div className="flex items-center gap-3">
                  <span
                    className={`rounded-full border px-3 py-1 text-xs font-bold ${
                      withdrawal.status === "PAID"
                        ? "border-[#b66dff]/40 text-[#b66dff]"
                        : withdrawal.status === "REJECTED"
                        ? "border-red-500/30 text-red-400"
                        : "border-white/10 text-white/40"
                    }`}
                  >
                    {withdrawal.status.toLowerCase()}
                  </span>
                  <span className="font-bold text-white">{Number(withdrawal.amount).toFixed(2)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
