import { prisma } from "@/lib/prisma";
import { getStripe } from "@/lib/stripe";

/**
 * One connected account per seller.
 *
 * quickshop looks accounts up by scanning Stripe metadata because it has no
 * database; here the id lives on the user row, so this is a single indexed read.
 */
export async function getOrCreateAccount(user) {
  if (user.stripeAccountId) return user.stripeAccountId;

  const stripe = getStripe();

  // The seller pays Stripe's fee and owns refunds, chargebacks and negative
  // balances. Stripe rejects that split alongside the Express dashboard, so
  // sellers get the full dashboard instead.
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

  await prisma.user.update({
    where: { id: user.id },
    data: { stripeAccountId: account.id },
  });

  return account.id;
}

export async function getAccountStatus(accountId) {
  const account = await getStripe().accounts.retrieve(accountId);
  const requirements = account.requirements ?? {};

  const ready = Boolean(account.charges_enabled && account.payouts_enabled);
  // Things the seller still has to enter. pending_verification is deliberately
  // excluded: that is Stripe checking what was already submitted, not a to-do.
  const dueCount = [
    ...(requirements.currently_due ?? []),
    ...(requirements.past_due ?? []),
  ].length;

  // Details are in and nothing is outstanding, but the account is not live yet:
  // Stripe is reviewing. Sending the seller back through onboarding here does
  // nothing, so the UI must not offer it.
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
  };
}
