import { prisma } from "@/lib/prisma";
import { checkBotSecret } from "@/lib/bot-auth";
import { getStripe, isStripeConfigured } from "@/lib/stripe";
import { buyerInvoicesFor, invoiceForPayment, stripeDocumentUrl } from "@/lib/billing-documents";

export const dynamic = "force-dynamic";

const STRIPE_CALL = { timeout: 4_000, maxNetworkRetries: 0 };

// The receipt and, when the seller issues them, the invoice PDF of one Discord sale. The bot asks right after
// delivering and shows them only to the buyer. A Stripe failure answers without links rather than an error.
// Subscription invoices always exist in Stripe, so they are only offered when the seller turned on invoices for buyers.
export async function GET(request) {
  if (!checkBotSecret(request)) {
    return Response.json({ error: true, message: "Unauthorized" }, { status: 401 });
  }

  const saleId = new URL(request.url).searchParams.get("sale_id");
  if (!saleId) return Response.json({ error: true, message: "sale_id required" }, { status: 400 });

  const sale = await prisma.sale.findUnique({
    where: { id: saleId },
    select: {
      source: true,
      paymentIntentId: true,
      discordUserId: true,
      roleSubscriptionId: true,
      seller: { select: { stripeAccountId: true } },
    },
  });
  if (!sale || sale.source !== "GUILD" || !sale.discordUserId) {
    return Response.json({ error: true, message: "Unknown sale" }, { status: 404 });
  }

  const documents = {
    error: false,
    receipt_url: null,
    invoice_pdf: null,
    ...(sale.roleSubscriptionId ? { subscription_id: sale.roleSubscriptionId } : {}),
  };
  const account = sale.seller?.stripeAccountId;
  if (!sale.paymentIntentId || !account || !isStripeConfigured()) return Response.json(documents);

  const stripe = getStripe();
  const options = { stripeAccount: account, ...STRIPE_CALL };
  const invoices = sale.roleSubscriptionId ? await buyerInvoicesFor(stripe, account) : true;
  const [intent, invoice] = await Promise.allSettled([
    stripe.paymentIntents.retrieve(sale.paymentIntentId, { expand: ["latest_charge"] }, options),
    invoices ? invoiceForPayment(stripe, sale.paymentIntentId, options) : null,
  ]);

  if (intent.status === "fulfilled") documents.receipt_url = stripeDocumentUrl(intent.value?.latest_charge?.receipt_url);
  else console.error(`receipt link for sale ${saleId} failed:`, intent.reason?.code ?? intent.reason?.message ?? intent.reason);
  if (invoice.status === "fulfilled") {
    if (invoice.value?.status === "paid") documents.invoice_pdf = stripeDocumentUrl(invoice.value.invoice_pdf);
  } else {
    console.error(`invoice link for sale ${saleId} failed:`, invoice.reason?.code ?? invoice.reason?.message ?? invoice.reason);
  }
  return Response.json(documents);
}
