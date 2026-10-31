import assert from "node:assert/strict";
import { test } from "node:test";
import Stripe from "stripe";
import { loadModule } from "./helpers.mjs";

test("both endpoint signing secrets verify real Stripe signatures; tampering is rejected", async () => {
  const stripe = new Stripe("sk_test_local_signature_test");
  const env = {
    STRIPE_SECRET_KEY: "sk_test_local_signature_test",
    STRIPE_WEBHOOK_SECRET: "whsec_platform_test",
    STRIPE_WEBHOOK_SECRET_CONNECT: "whsec_connect_test",
  };
  const { constructWebhookEvent } = await loadModule("src/lib/stripe.js", {
    stripe: { default: Stripe },
  }, { process: { env } });
  const payload = JSON.stringify({ id: "evt_test", type: "checkout.session.async_payment_succeeded", data: { object: {} } });
  for (const secret of [env.STRIPE_WEBHOOK_SECRET, env.STRIPE_WEBHOOK_SECRET_CONNECT]) {
    const signature = stripe.webhooks.generateTestHeaderString({ payload, secret });
    assert.equal(constructWebhookEvent(payload, signature).id, "evt_test");
    assert.throws(() => constructWebhookEvent(`${payload} `, signature));
  }
  const wrong = stripe.webhooks.generateTestHeaderString({ payload, secret: "whsec_wrong" });
  assert.throws(() => constructWebhookEvent(payload, wrong));
});

test("bot delivery queue excludes refunded purchases", async () => {
  let filter;
  const { GET } = await loadModule("src/app/api/bot/deliveries/route.js", {
    "@/lib/bot-auth": { checkBotSecret: () => true },
    "@/lib/prisma": { prisma: {
      sale: { findMany: async ({ where }) => { filter = where; return []; } },
      payLink: { findMany: async () => [] },
    } },
  });
  const response = await GET(new Request("https://quickpay.example"));
  assert.equal(response.status, 200);
  assert.equal(filter.refundedAt, null);
  assert.equal(filter.delivered, false);
});
