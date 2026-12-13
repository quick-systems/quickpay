// Seller preference stored on the connected Stripe account, shared by quickshop and quickpay.
export const BUYER_INVOICES_KEY = "quicksystems_buyer_invoices";

const INVOICE_STATUS = { paid: "Paid", open: "Due", void: "Void", uncollectible: "Unpaid" };
const CREDIT_REASON = { duplicate: "duplicate", fraudulent: "fraudulent" };
const LINKABLE_REFUND = new Set(["succeeded", "pending"]);
// https://docs.stripe.com/currencies#zero-decimal
const ZERO_DECIMAL = new Set(["BIF", "CLP", "DJF", "GNF", "JPY", "KMF", "KRW", "MGA", "PYG", "RWF", "UGX", "VND", "VUV", "XAF", "XOF", "XPF"]);

const idOf = (value) => (typeof value === "string" ? value : value?.id ?? null);

export function automaticTaxOn(env = globalThis.process?.env ?? {}) {
  return env.STRIPE_AUTOMATIC_TAX === "1";
}

export function proCheckoutBilling({ automaticTax = automaticTaxOn() } = {}) {
  return {
    billing_address_collection: "required",
    tax_id_collection: { enabled: true },
    customer_update: { name: "auto", address: "auto" },
    ...(automaticTax ? { automatic_tax: { enabled: true } } : {}),
  };
}

export function buyerInvoicesOn(account) {
  return account?.metadata?.[BUYER_INVOICES_KEY] === "on";
}

const invoiceSettings = new Map();
const SETTING_TTL_MS = 60_000;
const MAX_REMEMBERED = 10_000;

export function rememberBuyerInvoices(accountId, value) {
  if (invoiceSettings.size >= MAX_REMEMBERED) invoiceSettings.clear();
  invoiceSettings.set(accountId, { value, at: Date.now() });
}

export async function buyerInvoicesFor(stripe, accountId) {
  if (!accountId) return false;
  const cached = invoiceSettings.get(accountId);
  if (cached && cached.at > Date.now() - SETTING_TTL_MS) return cached.value;
  try {
    const value = buyerInvoicesOn(await stripe.accounts.retrieve(accountId));
    rememberBuyerInvoices(accountId, value);
    return value;
  } catch (error) {
    console.error(`buyer invoice setting of ${accountId} could not be read:`, error?.code ?? error?.message ?? error);
    return false;
  }
}

export async function setBuyerInvoices(stripe, accountId, enabled) {
  const account = await stripe.accounts.update(accountId, { metadata: { [BUYER_INVOICES_KEY]: enabled ? "on" : "" } });
  const value = buyerInvoicesOn(account);
  rememberBuyerInvoices(accountId, value);
  return value;
}

export function buyerInvoiceParams(enabled, metadata = {}) {
  if (!enabled) return {};
  return {
    invoice_creation: { enabled: true, invoice_data: { metadata } },
    tax_id_collection: { enabled: true },
    billing_address_collection: "required",
  };
}

export function stripeDocumentUrl(value) {
  if (typeof value !== "string" || !value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return null;
    return url.hostname === "stripe.com" || url.hostname.endsWith(".stripe.com") ? url.toString() : null;
  } catch {
    return null;
  }
}

const amountOf = (minor, currency) => Number(minor ?? 0) / (ZERO_DECIMAL.has(currency) ? 1 : 100);

export function invoiceView(invoice) {
  if (!invoice?.id || !INVOICE_STATUS[invoice.status]) return null;
  const currency = String(invoice.currency ?? "usd").toUpperCase();
  const line = invoice.lines?.data?.[0];
  return {
    id: invoice.id,
    number: invoice.number ?? null,
    created: Number(invoice.created) * 1000,
    status: invoice.status,
    statusLabel: INVOICE_STATUS[invoice.status],
    total: amountOf(invoice.total, currency),
    currency,
    description: line?.description || invoice.description || null,
    url: stripeDocumentUrl(invoice.hosted_invoice_url),
    pdf: stripeDocumentUrl(invoice.invoice_pdf),
  };
}

export function creditNoteView(note, numbers = new Map()) {
  if (!note?.id || note.status === "void") return null;
  const currency = String(note.currency ?? "usd").toUpperCase();
  const invoice = idOf(note.invoice);
  return {
    id: note.id,
    number: note.number ?? null,
    created: Number(note.created) * 1000,
    total: amountOf(note.total, currency),
    currency,
    invoice: numbers.get(invoice) ?? null,
    pdf: stripeDocumentUrl(note.pdf),
  };
}

export async function billingDocuments(stripe, customer, { limit = 24 } = {}) {
  if (!customer) return { invoices: [], creditNotes: [] };
  const [invoices, notes] = await Promise.all([
    stripe.invoices.list({ customer, limit }),
    stripe.creditNotes.list({ customer, limit }),
  ]);
  const numbers = new Map((invoices?.data ?? []).map((invoice) => [invoice.id, invoice.number ?? null]));
  return {
    invoices: (invoices?.data ?? []).map(invoiceView).filter(Boolean),
    creditNotes: (notes?.data ?? []).map((note) => creditNoteView(note, numbers)).filter(Boolean),
  };
}

export function invoiceApp(invoice) {
  return invoice?.parent?.subscription_details?.metadata?.app ?? null;
}

export async function invoiceForPayment(stripe, paymentIntentId, options) {
  const list = await stripe.invoicePayments.list(
    { payment: { type: "payment_intent", payment_intent: paymentIntentId }, limit: 1, expand: ["data.invoice"] },
    options
  );
  const invoice = list?.data?.[0]?.invoice;
  if (!invoice) return null;
  return typeof invoice === "object" ? invoice : stripe.invoices.retrieve(invoice, {}, options);
}

// Gives every refund of an invoiced payment its credit note, once.
export async function creditRefunds(stripe, { paymentIntentId, stripeAccount = null, owns = null }) {
  if (!paymentIntentId) return [];
  const options = stripeAccount ? { stripeAccount } : undefined;
  const invoice = await invoiceForPayment(stripe, paymentIntentId, options);
  if (!invoice?.id || invoice.status !== "paid") return [];
  if (owns && !owns(invoice)) return [];

  const [refunds, notes] = await Promise.all([
    stripe.refunds.list({ payment_intent: paymentIntentId, limit: 100 }, options),
    stripe.creditNotes.list({ invoice: invoice.id, limit: 100 }, options),
  ]);
  const linked = new Set(
    (notes?.data ?? [])
      .filter((note) => note.status !== "void")
      .flatMap((note) => (note.refunds ?? []).map((entry) => idOf(entry.refund)))
  );

  const created = [];
  for (const refund of refunds?.data ?? []) {
    if (!LINKABLE_REFUND.has(refund.status) || linked.has(refund.id) || !(refund.amount > 0)) continue;
    const reason = CREDIT_REASON[refund.reason];
    const note = await stripe.creditNotes.create(
      {
        invoice: invoice.id,
        amount: refund.amount,
        refunds: [{ refund: refund.id, amount_refunded: refund.amount }],
        ...(reason ? { reason } : {}),
        metadata: { refund: refund.id },
      },
      { ...options, idempotencyKey: `credit-note:${refund.id}` }
    );
    linked.add(refund.id);
    created.push(note);
  }
  return created;
}

// Links a buyer can keep: the connected account's Stripe receipt and, when one was made, its invoice.
// Pass invoiceId: null when the payment is known to have no invoice, to skip the lookup.
export async function paymentDocuments(stripe, { paymentIntentId, invoiceId, stripeAccount }) {
  const options = stripeAccount ? { stripeAccount } : undefined;
  const documents = { receiptUrl: null, invoiceUrl: null, invoicePdf: null, invoiceNumber: null };
  if (paymentIntentId) {
    try {
      const intent = await stripe.paymentIntents.retrieve(paymentIntentId, { expand: ["latest_charge"] }, options);
      documents.receiptUrl = stripeDocumentUrl(intent?.latest_charge?.receipt_url);
    } catch (error) {
      console.error(`receipt link for ${paymentIntentId} failed:`, error?.code ?? error?.message ?? error);
    }
  }
  try {
    const invoice = invoiceId
      ? await stripe.invoices.retrieve(invoiceId, {}, options)
      : invoiceId === undefined && paymentIntentId
        ? await invoiceForPayment(stripe, paymentIntentId, options)
        : null;
    if (invoice?.id && invoice.status !== "draft") {
      documents.invoiceUrl = stripeDocumentUrl(invoice.hosted_invoice_url);
      documents.invoicePdf = stripeDocumentUrl(invoice.invoice_pdf);
      documents.invoiceNumber = invoice.number ?? null;
    }
  } catch (error) {
    console.error(`invoice link for ${paymentIntentId || invoiceId} failed:`, error?.code ?? error?.message ?? error);
  }
  return documents;
}
