import assert from "node:assert/strict";
import { test } from "node:test";

import { loadModule } from "./helpers.mjs";

const RECEIPT = "https://pay.stripe.com/receipts/payment/abc_DEF-123?s=ap";
const PDF = "https://pay.stripe.com/invoice/acct_1/test_inv/pdf?s=ap";

async function documentsRoute({ sale, intent = null, invoice = null, fail = {} }) {
  const calls = [];
  const stripe = {
    paymentIntents: {
      retrieve: async (id, params, options) => {
        calls.push(["intent", id, options]);
        if (fail.intent) throw Object.assign(new Error("timeout"), { code: "timeout" });
        return intent;
      },
    },
    invoicePayments: {
      list: async (params, options) => {
        calls.push(["invoice", params.payment.payment_intent, options]);
        if (fail.invoice) throw Object.assign(new Error("down"), { code: "api_error" });
        return { data: invoice ? [{ invoice }] : [] };
      },
    },
  };
  const route = await loadModule("src/app/api/bot/deliveries/documents/route.js", {
    "@/lib/prisma": { prisma: { sale: { findUnique: async ({ where }) => (where.id === "sale_1" ? sale : null) } } },
    "@/lib/bot-auth": { checkBotSecret: (request) => request.headers.get("x-bot-secret") === "s" },
    "@/lib/stripe": { getStripe: () => stripe, isStripeConfigured: () => true },
  }, { URL, Promise });
  const get = async (id = "sale_1", secret = "s") => {
    const response = await route.GET(new Request(`https://quickpay.test/api/bot/deliveries/documents?sale_id=${id}`, { headers: { "x-bot-secret": secret } }));
    return { status: response.status, body: await response.json() };
  };
  return { get, calls };
}

const guildSale = { source: "GUILD", paymentIntentId: "pi_1", discordUserId: "200000000000000001", seller: { stripeAccountId: "acct_1" } };

test("the bot gets the buyer's receipt and the invoice PDF from the seller's account", async () => {
  const { get, calls } = await documentsRoute({
    sale: guildSale,
    intent: { id: "pi_1", latest_charge: { receipt_url: RECEIPT } },
    invoice: { id: "in_1", status: "paid", invoice_pdf: PDF },
  });
  const { status, body } = await get();
  assert.equal(status, 200);
  assert.deepEqual({ ...body }, { error: false, receipt_url: RECEIPT, invoice_pdf: PDF });
  for (const [, , options] of calls) {
    assert.equal(options.stripeAccount, "acct_1");
    assert.ok(options.timeout <= 5_000, "a slow Stripe never holds up the DM for long");
  }
});

test("without invoices, or when Stripe fails, the bot still gets an answer, just with fewer links", async () => {
  const plain = await documentsRoute({ sale: guildSale, intent: { id: "pi_1", latest_charge: { receipt_url: RECEIPT } } });
  assert.deepEqual({ ...(await plain.get()).body }, { error: false, receipt_url: RECEIPT, invoice_pdf: null });

  const draft = await documentsRoute({ sale: guildSale, intent: { latest_charge: { receipt_url: "https://evil.example/r" } }, invoice: { id: "in_1", status: "draft", invoice_pdf: PDF } });
  assert.deepEqual({ ...(await draft.get()).body }, { error: false, receipt_url: null, invoice_pdf: null });

  const saved = console.error;
  console.error = () => {};
  try {
    const down = await documentsRoute({ sale: guildSale, fail: { intent: true, invoice: true } });
    const { status, body } = await down.get();
    assert.equal(status, 200);
    assert.deepEqual({ ...body }, { error: false, receipt_url: null, invoice_pdf: null });
  } finally {
    console.error = saved;
  }
});

test("only the bot can ask, and only for Discord sales", async () => {
  const route = await documentsRoute({ sale: { ...guildSale, source: "WEBSITE" } });
  assert.equal((await route.get("sale_1", "wrong")).status, 401);
  assert.equal((await route.get("sale_1")).status, 404);
  assert.equal((await route.get("sale_404")).status, 404);
  assert.equal(route.calls.length, 0);
});

test("receipt and invoice links render as buttons in the DM and the confirmation, in the server language", async () => {
  const bot = await loadModule("src/lib/bot-theme.js", {}, { URL, JSON, Math });
  const documents = { receiptUrl: RECEIPT, invoicePdf: PDF };
  const links = (message) => message.blocks.filter((block) => block.type === "link").map((block) => [block.label, block.url]);

  assert.deepEqual(JSON.parse(JSON.stringify(links(bot.renderBotMessage("delivery", null, { product: "VIP", documents })))), [
    ["Receipt", RECEIPT],
    ["Invoice (PDF)", PDF],
  ]);
  const polish = bot.renderBotMessage("complete", { locale: "pl" }, { product: "VIP", dmSent: true, documents: { receiptUrl: RECEIPT } });
  assert.deepEqual(JSON.parse(JSON.stringify(links(polish))), [["Potwierdzenie", RECEIPT]]);

  const tampered = bot.renderBotMessage("delivery", null, { product: "VIP", documents: { receiptUrl: "https://stripe.com.evil.example/r", invoicePdf: "http://pay.stripe.com/x" } });
  assert.equal(links(tampered).length, 0);
  const before = bot.renderBotMessage("complete", null, { product: "VIP", dmSent: true });
  assert.equal(links(before).length, 0, "messages without documents look exactly as before");
});

test("every language has the receipt and invoice texts", async () => {
  const i18n = await loadModule("src/lib/bot-i18n.js", {}, { Intl, Math, JSON });
  for (const locale of i18n.BOT_LOCALES.filter((code) => code !== "en")) {
    for (const text of ["Receipt", "Invoice (PDF)", "Your receipt for this payment.", "Your invoice for this payment."]) {
      assert.notEqual(i18n.tr(locale, text), text, `${locale}: ${text}`);
    }
  }
});
