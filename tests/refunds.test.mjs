import assert from "node:assert/strict";
import { test } from "node:test";

import { chargeHasApplicationFee, refundFailureMessage, refundPayment } from "../src/lib/refunds.js";

function stripeWith({ charge, chargeId = null, failures = [] } = {}) {
  const calls = { retrieve: [], charges: [], refunds: [] };
  const stripe = {
    paymentIntents: {
      retrieve: async (id, params, options) => {
        calls.retrieve.push({ id, params, options });
        return { id, latest_charge: chargeId ?? charge ?? null };
      },
    },
    charges: {
      retrieve: async (id, params, options) => {
        calls.charges.push({ id, options });
        return charge;
      },
    },
    refunds: {
      create: async (params, options) => {
        calls.refunds.push({ params, options });
        const failure = failures.shift();
        if (failure) throw failure;
        return { id: `re_${calls.refunds.length}`, status: "succeeded" };
      },
    },
  };
  return { stripe, calls };
}

const withFee = { id: "ch_fee", application_fee: "fee_1", application_fee_amount: 50 };
const noFee = { id: "ch_nofee", application_fee: null, application_fee_amount: null };
const request = { paymentIntentId: "pi_1", stripeAccount: "acct_seller", idempotencyKey: "order-refund-o1" };

test("a payment that carried a platform fee refunds the fee with the money", async () => {
  const { stripe, calls } = stripeWith({ charge: withFee });
  const result = await refundPayment(stripe, request);
  assert.equal(result.applicationFeeRefunded, true);
  assert.deepEqual(calls.refunds, [{ params: { payment_intent: "pi_1", refund_application_fee: true }, options: { stripeAccount: "acct_seller", idempotencyKey: "order-refund-o1" } }]);
  assert.deepEqual(calls.retrieve[0].params, { expand: ["latest_charge"] });
  assert.deepEqual(calls.retrieve[0].options, { stripeAccount: "acct_seller" });
});

test("a Pro payment without a platform fee is refunded without refund_application_fee", async () => {
  const { stripe, calls } = stripeWith({ charge: noFee });
  const result = await refundPayment(stripe, request);
  assert.equal(result.applicationFeeRefunded, false);
  assert.equal(calls.refunds.length, 1);
  assert.deepEqual(calls.refunds[0].params, { payment_intent: "pi_1" });
  assert.equal("refund_application_fee" in calls.refunds[0].params, false);
});

test("a zero platform fee counts as no fee", async () => {
  assert.equal(chargeHasApplicationFee({ application_fee: "fee_1", application_fee_amount: 0 }), false);
  assert.equal(chargeHasApplicationFee({ application_fee: { id: "fee_1", amount: 0 } }), false);
  assert.equal(chargeHasApplicationFee({ application_fee: { id: "fee_1", amount: 12 } }), true);
  assert.equal(chargeHasApplicationFee(null), false);
});

test("the decision follows the payment, not the shop's current plan", async () => {
  const boughtOnFreeNowPro = stripeWith({ charge: withFee });
  assert.equal((await refundPayment(boughtOnFreeNowPro.stripe, request)).applicationFeeRefunded, true);
  const boughtOnProNowFree = stripeWith({ charge: noFee });
  assert.equal((await refundPayment(boughtOnProNowFree.stripe, request)).applicationFeeRefunded, false);
});

test("an unexpanded charge id is looked up on the connected account", async () => {
  const { stripe, calls } = stripeWith({ chargeId: "ch_fee", charge: withFee });
  const result = await refundPayment(stripe, request);
  assert.equal(result.applicationFeeRefunded, true);
  assert.deepEqual(calls.charges, [{ id: "ch_fee", options: { stripeAccount: "acct_seller" } }]);
});

test("a refund is always the full amount: no amount is ever sent", async () => {
  for (const charge of [withFee, noFee]) {
    const { stripe, calls } = stripeWith({ charge });
    await refundPayment(stripe, request);
    assert.equal("amount" in calls.refunds[0].params, false);
  }
});

test("when Stripe says the payment has no fee to refund, it refunds once more without the fee and never twice", async () => {
  const missing = Object.assign(new Error("The record ch_x has no application fee to refund. Remove refund_application_fee from the request."), {
    type: "StripeInvalidRequestError",
    param: "refund_application_fee",
    requestId: "req_1",
  });
  const { stripe, calls } = stripeWith({ charge: withFee, failures: [missing] });
  const result = await refundPayment(stripe, request);
  assert.equal(result.applicationFeeRefunded, false);
  assert.equal(calls.refunds.length, 2);
  assert.deepEqual(calls.refunds[1].params, { payment_intent: "pi_1" });
  assert.equal(calls.refunds[1].options.idempotencyKey, "order-refund-o1:no-fee");
});

test("any other Stripe error is thrown and nothing is retried", async () => {
  const declined = Object.assign(new Error("insufficient"), { type: "StripeInvalidRequestError", code: "balance_insufficient" });
  const { stripe, calls } = stripeWith({ charge: withFee, failures: [declined] });
  await assert.rejects(refundPayment(stripe, request), (error) => error.code === "balance_insufficient");
  assert.equal(calls.refunds.length, 1);

  const feeError = Object.assign(new Error("fee transfer failed"), { type: "StripeInvalidRequestError", code: "transfer_failed" });
  const second = stripeWith({ charge: withFee, failures: [feeError] });
  await assert.rejects(refundPayment(second.stripe, request));
  assert.equal(second.calls.refunds.length, 1);
});

test("a missing fee error on a payment we already treated as fee free is not retried", async () => {
  const missing = Object.assign(new Error("no application fee to refund"), { param: "refund_application_fee" });
  const { stripe, calls } = stripeWith({ charge: noFee, failures: [missing] });
  await assert.rejects(refundPayment(stripe, request));
  assert.equal(calls.refunds.length, 1);
});

test("failure messages explain the reason and say that no money was returned, without internals", () => {
  const cases = [
    { code: "charge_disputed" },
    { code: "balance_insufficient" },
    { param: "refund_application_fee", message: "no application fee to refund" },
    { type: "StripeConnectionError" },
    { message: "Error: at Object.<anonymous> (/srv/app.js:1:1)" },
  ];
  for (const error of cases) {
    const message = refundFailureMessage(error);
    assert.match(message, /No money was returned/);
    assert.doesNotMatch(message, /at Object|\/srv\/|req_|ch_/);
  }
  assert.notEqual(refundFailureMessage({ code: "charge_disputed" }), "Refund failed");
});
