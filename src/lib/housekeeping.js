// SUBSCRIPTION_PRODUCT_PREFIX in role-subscriptions.js. Repeated here because this file also runs under plain Node
// (tests/migrate-fresh-pg.test.mjs), where that module's imports do not resolve.
const SUBSCRIPTION_PRODUCT_PREFIX = "rsp_";

export const PAY_LINK_RETENTION_DAYS = 30;
// A role subscription is recorded only when it matches the pay link of the checkout that started it, and its first
// event can arrive long after the link expired (Stripe gave up on the earlier ones, and a yearly plan sends nothing
// for a year). So its link is kept until the subscription is recorded or the checkout is known to have expired, and
// at most this long, which outlasts a yearly renewal and Stripe's three days of retries.
export const SUBSCRIPTION_PAY_LINK_RETENTION_DAYS = 400;

export async function pruneExpired(db) {
  await db.$executeRaw`DELETE FROM "quicksystems"."rate_limits" WHERE "resetAt" < now() - interval '1 hour'`;
  await db.$executeRaw`DELETE FROM "quicksystems"."sessions" WHERE "expires" < now()`;
  await db.$executeRaw`
    DELETE FROM "quicksystems"."pay_links"
    WHERE "expiresAt" < now() - make_interval(days => ${PAY_LINK_RETENTION_DAYS})
      AND ("discountCodeId" IS NULL OR "discountReleased" OR "status" = 'EXPIRED')
      AND (
        "productId" IS NULL
        OR NOT starts_with("productId", ${SUBSCRIPTION_PRODUCT_PREFIX})
        OR "status" = 'EXPIRED'
        OR "expiresAt" < now() - make_interval(days => ${SUBSCRIPTION_PAY_LINK_RETENTION_DAYS})
        OR EXISTS (SELECT 1 FROM "quicksystems"."role_subscriptions" s WHERE s."payLinkId" = "pay_links"."id")
      )`;
}
