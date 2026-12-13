import { prisma } from "@/lib/prisma";
import { getStripe } from "@/lib/stripe";
import { buyerInvoicesOn, rememberBuyerInvoices } from "@/lib/billing-documents";

export async function getOrCreateAccount(user) {
  if (user.stripeAccountId) return user.stripeAccountId;

  const stripe = getStripe();

  const account = await stripe.accounts.create({
    email: user.email,
    controller: {
      fees: { payer: "account" },
      losses: { payments: "stripe" },
      requirement_collection: "stripe",
      stripe_dashboard: { type: "full" },
    },
    business_profile: {
      name: user.name || undefined,
      product_description: "Digital goods sold through a quickpay shop",
    },
    capabilities: {
      card_payments: { requested: true },
      transfers: { requested: true },
    },
    metadata: { quickpay_user: user.id },
  });

  const saved = await prisma.user.updateMany({
    where: { id: user.id, stripeAccountId: null, deletedAt: null, deletionRequestedAt: null },
    data: { stripeAccountId: account.id },
  });
  if (saved.count > 0) return account.id;

  await stripe.accounts
    .update(account.id, { metadata: { quickpay_user: "" } })
    .catch((error) => console.error("could not clear an unused Stripe account:", error?.message || error));
  const current = await prisma.user.findUnique({
    where: { id: user.id },
    select: { stripeAccountId: true, deletedAt: true, deletionRequestedAt: true },
  });
  if (!current?.stripeAccountId || current.deletedAt || current.deletionRequestedAt) {
    throw new Error("the account was closed while Stripe onboarding started");
  }
  return current.stripeAccountId;
}

export async function getAccountStatus(accountId) {
  const account = await getStripe().accounts.retrieve(accountId);
  const requirements = account.requirements ?? {};
  const buyerInvoices = buyerInvoicesOn(account);
  rememberBuyerInvoices(accountId, buyerInvoices);

  const ready = Boolean(account.charges_enabled && account.payouts_enabled);
  const dueCount = [
    ...(requirements.currently_due ?? []),
    ...(requirements.past_due ?? []),
  ].length;

  const pendingReview = Boolean(account.details_submitted) && !ready && dueCount === 0;

  return {
    id: account.id,
    chargesEnabled: Boolean(account.charges_enabled),
    payoutsEnabled: Boolean(account.payouts_enabled),
    detailsSubmitted: Boolean(account.details_submitted),
    ready,
    pendingReview,
    requirementsCount: dueCount,
    disabledReason: requirements.disabled_reason ?? null,
    country: account.country ?? null,
    defaultCurrency: account.default_currency ?? null,
    buyerInvoices,
  };
}
