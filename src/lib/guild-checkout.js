import { buyerInvoiceParams } from "@/lib/billing-documents";
import { isLocale, stripeLocale } from "@/lib/locales";

// What a /buy checkout asks Stripe for. The bot's checkout and the language switch on the pay page (pay-language.js)
// both build it here, so a page opened again in another language is the same checkout.

/** `asked` is a language the buyer picked: it stays in the address, so the pages after Stripe speak it too. */
function returnUrls({ base, guildId, payLinkId, locale, asked = false }) {
  const paid = asked || (isLocale(locale) && locale !== "en") ? `&lang=${locale}` : "";
  return {
    success_url: `${base}/paid?guild=${guildId}${paid}`,
    cancel_url: `${base}/pay/${payLinkId}/canceled${asked ? `?lang=${locale}` : ""}`,
  };
}

/** A one-off product: `amount` and `fee` in minor units, `expiresAt` in seconds or nothing for Stripe's 24 hours. */
export function paymentCheckoutParams({ base, guildId, payLinkId, locale, asked, currency, amount, name, fee, invoices, metadata, expiresAt = null }) {
  return {
    mode: "payment",
    locale: stripeLocale(locale),
    line_items: [{ quantity: 1, price_data: { currency: currency.toLowerCase(), unit_amount: amount, product_data: { name } } }],
    payment_intent_data: { application_fee_amount: fee },
    ...buyerInvoiceParams(invoices, { guild_id: guildId, product_id: metadata.product_id }),
    metadata,
    ...(expiresAt ? { expires_at: expiresAt } : {}),
    ...returnUrls({ base, guildId, payLinkId, locale, asked }),
  };
}

/** A role subscription: `price` is the Stripe price, `fee` a percentage, `customer` a returning buyer's or nothing. */
export function subscriptionCheckoutParams({ base, guildId, payLinkId, locale, asked, price, fee, customer = null, invoices, metadata, expiresAt = null }) {
  return {
    mode: "subscription",
    locale: stripeLocale(locale),
    line_items: [{ price, quantity: 1 }],
    subscription_data: { ...(fee > 0 ? { application_fee_percent: fee } : {}), metadata },
    ...(customer ? { customer, ...(invoices ? { customer_update: { name: "auto", address: "auto" } } : {}) } : {}),
    ...(invoices ? { tax_id_collection: { enabled: true }, billing_address_collection: "required" } : {}),
    metadata,
    ...(expiresAt ? { expires_at: expiresAt } : {}),
    ...returnUrls({ base, guildId, payLinkId, locale, asked }),
  };
}
