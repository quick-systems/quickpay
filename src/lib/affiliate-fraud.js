// Self-referral detection when a referred sale is recorded, and the informational signals the affiliate list shows.
// Nothing here penalises an affiliate on its own: a flagged referral only carries no commission until the seller
// looks at it and clears the flag, and the signals are badges for the seller to read.

// Gmail ignores dots in the name part and both providers ignore a "+tag", so the same inbox is not missed by spelling.
const DOTLESS = new Set(["gmail.com", "googlemail.com"]);

export function normaliseEmail(value) {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  const at = email.lastIndexOf("@");
  if (at <= 0 || at === email.length - 1) return null;
  let name = email.slice(0, at).split("+")[0];
  let domain = email.slice(at + 1);
  if (DOTLESS.has(domain)) {
    name = name.replace(/\./g, "");
    domain = "gmail.com";
  }
  return name ? `${name}@${domain}` : null;
}

const discordId = (value) => (typeof value === "string" && /^\d{5,25}$/.test(value.trim()) ? value.trim() : null);

/**
 * "self_referral" when the buyer is the affiliate (the affiliate's email, the email of the account linked to the
 * affiliate, or that account's Discord) or the buyer is the seller (the seller's email or Discord), otherwise null.
 * `affiliate` is { email, userEmail, discordIds }, `seller` is { email, discordIds }.
 */
export function selfReferralReason({ buyerEmail = null, buyerDiscordId = null, affiliate = {}, seller = {} } = {}) {
  const email = normaliseEmail(buyerEmail);
  const discord = discordId(buyerDiscordId);
  const emails = [affiliate.email, affiliate.userEmail, seller.email].map(normaliseEmail).filter(Boolean);
  const discords = [...(affiliate.discordIds ?? []), ...(seller.discordIds ?? [])].map(discordId).filter(Boolean);
  if (email && emails.includes(email)) return "self_referral";
  if (discord && discords.includes(discord)) return "self_referral";
  return null;
}

// Below these counts a rate says little, so no badge is shown.
export const SIGNAL_MIN_SALES = 4;
export const HIGH_REFUND_RATE = 0.3;
export const HIGH_FLAGGED_SHARE = 0.2;
export const VISITS_MIN = 200;
export const HIGH_VISITS_PER_SALE = 250;

/**
 * Informational fraud signals for one affiliate. `sales` counts referred sales, `refunded` those fully refunded or
 * lost in a dispute, `flagged` those flagged, `visits` the link visits counted and `linkSales` the sales that came
 * through a link on days visits were counted. Returns the signals that apply, each with the number behind it.
 */
export function fraudSignals({ sales = 0, refunded = 0, flagged = 0, visits = 0, linkSales = 0 } = {}) {
  const signals = [];
  const refundRate = sales > 0 ? refunded / sales : 0;
  const flaggedShare = sales > 0 ? flagged / sales : 0;
  if (sales >= SIGNAL_MIN_SALES && refundRate >= HIGH_REFUND_RATE) signals.push({ key: "refunds", value: refundRate });
  if (flagged > 0 && (flaggedShare >= HIGH_FLAGGED_SHARE || sales < SIGNAL_MIN_SALES)) signals.push({ key: "flagged", value: flaggedShare });
  if (visits >= VISITS_MIN && (linkSales === 0 || visits / linkSales >= HIGH_VISITS_PER_SALE)) {
    signals.push({ key: "visits", value: linkSales > 0 ? visits / linkSales : null });
  }
  return signals;
}
