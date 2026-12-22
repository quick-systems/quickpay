import { apiWorkspace } from "@/lib/workspace";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { DEFAULT_HOLD_DAYS, PAYOUT_NOTE_MAX, balances, commissionMinor, commissionState } from "@/lib/affiliates";
import { isCurrency } from "@/lib/currencies";

// Records that the seller paid what the affiliate is owed in one currency, outside quickpay: the approved commission
// (past the seller's hold period, not refunded, not lost in a dispute, not flagged). Pending commission is left for
// a later payout. quickpay never moves this money; the payout is a line in the ledger.
export async function POST(request, { params }) {
  const workspace = await apiWorkspace("affiliates.manage");
  if (workspace.response) return workspace.response;
  const sellerId = workspace.sellerId;

  const { id } = await params;
  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }

  const currency = String(body?.currency ?? "").toUpperCase();
  if (!isCurrency(currency)) return fail("Unsupported currency");
  const note = typeof body?.note === "string" ? body.note.replace(/[\u0000-\u001f\u007f]/g, " ").trim() : "";
  if (note.length > PAYOUT_NOTE_MAX) return fail(`The note can be at most ${PAYOUT_NOTE_MAX} characters`);

  const result = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`affiliate-payout:${id}`}))`;
    const affiliate = await tx.affiliate.findFirst({ where: { id, sellerId }, select: { id: true, seller: { select: { affiliateHoldDays: true } } } });
    if (!affiliate) return { status: 404 };
    const [referrals, payouts] = await Promise.all([
      tx.affiliateReferral.findMany({
        where: { affiliateId: id, currency },
        select: {
          id: true,
          createdAt: true,
          amountMinor: true,
          refundedMinor: true,
          reversed: true,
          flag: true,
          commissionPercent: true,
          currency: true,
          paidMinor: true,
          sale: { select: { disputedAt: true, disputeClosedAt: true } },
        },
      }),
      tx.affiliatePayout.findMany({ where: { affiliateId: id, currency }, select: { currency: true, amountMinor: true } }),
    ]);
    const now = new Date();
    const hold = { holdDays: affiliate.seller?.affiliateHoldDays ?? DEFAULT_HOLD_DAYS, now: now.getTime() };
    const owed = balances(referrals, payouts, hold).find((line) => line.currency === currency)?.owedMinor ?? 0;
    if (owed <= 0) return { status: 409 };
    const payout = await tx.affiliatePayout.create({
      data: { affiliateId: id, sellerId, currency, amountMinor: owed, note: note || null, createdAt: now },
      select: { id: true, currency: true, amountMinor: true, note: true, createdAt: true },
    });
    for (const referral of referrals) {
      // Pending commission waits for a later payout; reversed and approved referrals are settled at what they are now.
      if (commissionState(referral, hold) === "pending") continue;
      const due = commissionMinor(referral);
      if (referral.paidMinor !== due) await tx.affiliateReferral.update({ where: { id: referral.id }, data: { paidMinor: due, paidAt: now } });
    }
    return { status: 201, payout };
  });

  if (result.status === 404) return fail("Unknown affiliate", 404);
  if (result.status === 409) return fail("No approved commission is waiting in this currency right now", 409);
  return ok({ payout: result.payout }, { status: 201 });
}
