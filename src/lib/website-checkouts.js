// Website checkouts are embedded Stripe sessions that quickpay does not store. Before a website is
// deleted or a button changes, the sessions still open for it are closed on the seller's account,
// so nobody pays for a button that no longer exists or at its old price.

const LOOKBACK_S = 25 * 60 * 60;
const MAX_PAGES = 20;
const STRIPE_CALL = { timeout: 8_000, maxNetworkRetries: 1 };

export async function openWebsiteCheckouts(stripe, account, { websiteId, buttonId = null, now = Date.now() }) {
  const found = [];
  let startingAfter;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const list = await stripe.checkout.sessions.list(
      {
        status: "open",
        created: { gte: Math.floor(now / 1000) - LOOKBACK_S },
        limit: 100,
        ...(startingAfter ? { starting_after: startingAfter } : {}),
      },
      { stripeAccount: account, ...STRIPE_CALL }
    );
    const data = Array.isArray(list?.data) ? list.data : [];
    for (const session of data) {
      const meta = session?.metadata ?? {};
      if (meta.website_id !== websiteId) continue;
      if (buttonId && meta.button_id !== buttonId) continue;
      found.push(session.id);
    }
    if (!list?.has_more || !data.length) break;
    startingAfter = data[data.length - 1].id;
  }
  return found;
}

// Returns how many sessions were closed and how many are still open (paid or being paid right now).
export async function expireWebsiteCheckouts(stripe, account, options) {
  let expired = 0;
  let open = 0;
  for (const id of await openWebsiteCheckouts(stripe, account, options)) {
    try {
      await stripe.checkout.sessions.expire(id, {}, { stripeAccount: account, ...STRIPE_CALL });
      expired += 1;
    } catch {
      const session = await stripe.checkout.sessions.retrieve(id, {}, { stripeAccount: account, ...STRIPE_CALL }).catch(() => null);
      if (session?.status === "expired") expired += 1;
      else open += 1;
    }
  }
  return { expired, open };
}
