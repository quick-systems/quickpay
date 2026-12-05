const FEE_PARAM = "refund_application_fee";

export function chargeHasApplicationFee(charge) {
  if (!charge || typeof charge !== "object") return false;
  const fee = charge.application_fee;
  const feeId = typeof fee === "string" ? fee : fee && typeof fee === "object" ? fee.id : null;
  const amount = Number(charge.application_fee_amount ?? (fee && typeof fee === "object" ? fee.amount : 0) ?? 0);
  return Boolean(feeId) && Number.isFinite(amount) && amount > 0;
}

function missingApplicationFee(error) {
  return error?.param === FEE_PARAM || /no application fee to refund/i.test(String(error?.message ?? ""));
}

async function chargeFor(stripe, paymentIntentId, stripeAccount) {
  const intent = await stripe.paymentIntents.retrieve(paymentIntentId, { expand: ["latest_charge"] }, { stripeAccount });
  const charge = intent?.latest_charge;
  if (charge && typeof charge === "object") return charge;
  if (typeof charge === "string") return stripe.charges.retrieve(charge, {}, { stripeAccount });
  return null;
}

export async function refundPayment(stripe, { paymentIntentId, stripeAccount, idempotencyKey }) {
  const charge = await chargeFor(stripe, paymentIntentId, stripeAccount);
  const withFee = chargeHasApplicationFee(charge);
  const params = withFee ? { payment_intent: paymentIntentId, [FEE_PARAM]: true } : { payment_intent: paymentIntentId };
  try {
    const refund = await stripe.refunds.create(params, { stripeAccount, idempotencyKey });
    return { refund, applicationFeeRefunded: withFee };
  } catch (error) {
    if (!withFee || !missingApplicationFee(error)) throw error;
    const refund = await stripe.refunds.create({ payment_intent: paymentIntentId }, { stripeAccount, idempotencyKey: `${idempotencyKey}:no-fee` });
    return { refund, applicationFeeRefunded: false };
  }
}

export function refundAlreadyDone(error) {
  return error?.code === "charge_already_refunded";
}

export function refundFailureMessage(error) {
  const code = error?.code ?? error?.raw?.code;
  if (code === "charge_disputed") {
    return "This payment is disputed in Stripe, so it cannot be refunded until the dispute closes. No money was returned.";
  }
  if (code === "balance_insufficient" || code === "insufficient_funds") {
    return "Your Stripe balance is too low to cover this refund. Add funds in Stripe and try again. No money was returned.";
  }
  if (missingApplicationFee(error)) {
    return "Stripe refused the refund because this payment carries no platform fee. No money was returned. Try again in a moment.";
  }
  if (error?.type === "StripeConnectionError" || error?.type === "StripeAPIError") {
    return "Stripe did not answer. No money was returned. Try again in a moment.";
  }
  return "Stripe could not process the refund. No money was returned.";
}

export function logRefundFailure(error, reference) {
  console.error("refund failed", {
    reference,
    type: error?.type ?? null,
    code: error?.code ?? null,
    param: error?.param ?? null,
    statusCode: error?.statusCode ?? null,
    requestId: error?.requestId ?? error?.raw?.requestId ?? null,
  });
}
