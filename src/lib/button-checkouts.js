import { getStripe, isStripeConfigured } from "@/lib/stripe";
import { expireWebsiteCheckouts } from "@/lib/website-checkouts";

/**
 * Closes the Stripe checkouts still open for one website product, so nobody pays for a product that was switched
 * off or deleted. Returns how many were closed; a Stripe failure is logged and never blocks the seller's change.
 */
export async function closeButtonCheckouts(account, websiteId, buttonId) {
  if (!account || !isStripeConfigured()) return 0;
  try {
    const { expired, open } = await expireWebsiteCheckouts(getStripe(), account, { websiteId, buttonId });
    if (open > 0) console.error(`button ${buttonId} changed with ${open} checkout(s) still open`);
    return expired;
  } catch (error) {
    console.error(`could not close the open checkouts of button ${buttonId}:`, error?.message || error);
    return 0;
  }
}
