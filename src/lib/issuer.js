import { OWNER } from "@/content/legal-v2/owner";

// Who issues the platform's own documents: plan invoices, platform fee documents and their credit notes.
// The issuer is not registered for VAT, so these documents never carry or charge VAT.
const DEFAULT_VAT_NOTE = "Zwolniony z VAT na podstawie art. 113 ust. 1 ustawy o VAT. VAT exempt under art. 113(1) of the Polish VAT Act.";
const DEFAULT_ACTIVITY_NOTE = "Działalność nierejestrowana (art. 5 ustawy Prawo przedsiębiorców). Unregistered business activity under Polish law.";

const text = (value) => String(value ?? "").replace(/\s+/g, " ").trim();

export function issuer(env = globalThis.process?.env ?? {}) {
  return {
    name: text(env.ISSUER_NAME) || OWNER.name,
    address: text(env.ISSUER_ADDRESS) || OWNER.address.pl,
    vatNote: text(env.ISSUER_VAT_NOTE) || DEFAULT_VAT_NOTE,
    activityNote: text(env.ISSUER_ACTIVITY_NOTE) || DEFAULT_ACTIVITY_NOTE,
  };
}

export function issuerLines(env = globalThis.process?.env ?? {}) {
  const { name, address, vatNote, activityNote } = issuer(env);
  return [`Wystawca / Issuer: ${name}, ${address}`, vatNote, activityNote];
}

export const issuerFooter = (env = globalThis.process?.env ?? {}) => issuerLines(env).join("\n");

// Puts the issuer footer on the billing customer, which Stripe copies onto every invoice it creates for them.
export async function ensureIssuerFooter(stripe, customerId, env = globalThis.process?.env ?? {}) {
  if (!customerId) return false;
  const footer = issuerFooter(env);
  const customer = await stripe.customers.retrieve(customerId);
  if (!customer || customer.deleted) return false;
  if (customer.invoice_settings?.footer === footer) return false;
  await stripe.customers.update(customerId, { invoice_settings: { footer } });
  return true;
}
