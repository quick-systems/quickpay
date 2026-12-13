// Shared by quickpay and quickshop, byte for byte. Account deletion and the data export for tables
// added after the SQL functions account_deletion_blockers and account_data_export.

const BILLING = ["active", "trialing", "past_due"];

const rowsOf = (result) => (Array.isArray(result) ? result : []);

// A seller whose members still pay for role subscriptions cannot delete the account: Stripe would keep charging them.
export async function extraDeletionBlockers(db, userId) {
  const rows = rowsOf(await db.$queryRaw`
    SELECT r."guildId" AS "id", g."name" AS "name", count(*)::int AS "count"
    FROM "quicksystems"."role_subscriptions" r
    LEFT JOIN "quicksystems"."guilds" g ON g."id" = r."guildId"
    WHERE r."sellerId" = ${userId} AND r."status" = ANY (${BILLING})
    GROUP BY r."guildId", g."name"
    ORDER BY r."guildId"`);
  if (!rows.length) return [];
  const items = rows.map((row) => ({ id: row.id, name: row.name ?? null, count: Number(row.count) }));
  return [{ code: "role_subscriptions", count: items.reduce((sum, item) => sum + item.count, 0), items }];
}

// Deleting the account does not cancel what the user pays for as a buyer, so the page says so without blocking.
export async function deletionWarnings(db, userId) {
  const rows = rowsOf(await db.$queryRaw`
    SELECT count(*)::int AS "count"
    FROM "quicksystems"."role_subscriptions" r
    WHERE r."status" = ANY (${BILLING})
      AND r."discordUserId" IN (
        SELECT a."providerAccountId" FROM "quicksystems"."accounts" a
        WHERE a."userId" = ${userId} AND a."provider" = 'discord'
      )`);
  const count = Number(rows[0]?.count ?? 0);
  return count > 0 ? [{ code: "buyer_subscriptions", count }] : [];
}

// Sellers get their own rows in full, like their sales. Buyers and affiliates get their own side without
// anyone else's personal data, like purchases.
export async function exportExtras(db, userId) {
  const rows = rowsOf(await db.$queryRaw`
    WITH me AS (
      SELECT u."email" AS "email",
        coalesce((SELECT array_agg(a."providerAccountId") FROM "quicksystems"."accounts" a
                  WHERE a."userId" = u."id" AND a."provider" = 'discord'), ARRAY[]::text[]) AS "discordIds"
      FROM "quicksystems"."users" u WHERE u."id" = ${userId}
    ), mine AS (
      SELECT af.* FROM "quicksystems"."affiliates" af, me
      WHERE af."userId" = ${userId} OR (af."email" IS NOT NULL AND me."email" IS NOT NULL AND lower(af."email") = lower(me."email"))
    )
    SELECT jsonb_build_object(
      'roleSubscriptionPlans', (
        SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p."createdAt", p."id"), '[]'::jsonb)
        FROM "quicksystems"."role_subscription_products" p
        JOIN "quicksystems"."guilds" g ON g."id" = p."guildId"
        WHERE g."ownerId" = ${userId}
      ),
      'roleSubscriptionsSold', (
        SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r."createdAt", r."id"), '[]'::jsonb)
        FROM "quicksystems"."role_subscriptions" r WHERE r."sellerId" = ${userId}
      ),
      'roleSubscriptions', (
        SELECT coalesce(jsonb_agg(jsonb_build_object(
          'id', r."id",
          'guildId', r."guildId",
          'product', r."productName",
          'interval', r."interval",
          'amount', r."amount",
          'currency', r."currency",
          'status', r."status",
          'cancelAtPeriodEnd', r."cancelAtPeriodEnd",
          'currentPeriodEnd', r."currentPeriodEnd",
          'canceledAt', r."canceledAt",
          'endedAt', r."endedAt",
          'createdAt', r."createdAt"
        ) ORDER BY r."createdAt", r."id"), '[]'::jsonb)
        FROM "quicksystems"."role_subscriptions" r, me
        WHERE r."discordUserId" = ANY (me."discordIds")
      ),
      'websiteDiscountCodes', (
        SELECT coalesce(jsonb_agg(to_jsonb(dc) || jsonb_build_object(
          'redemptions', (
            SELECT coalesce(jsonb_agg(jsonb_build_object(
              'status', dr."status",
              'saleId', dr."saleId",
              'expiresAt', dr."expiresAt",
              'createdAt', dr."createdAt"
            ) ORDER BY dr."createdAt", dr."id"), '[]'::jsonb)
            FROM "quicksystems"."discount_redemptions" dr WHERE dr."discountCodeId" = dc."id"
          )
        ) ORDER BY dc."createdAt", dc."id"), '[]'::jsonb)
        FROM "quicksystems"."discount_codes" dc
        JOIN "quicksystems"."websites" w ON w."id" = dc."websiteId"
        WHERE w."ownerId" = ${userId}
      ),
      'affiliates', (
        SELECT coalesce(jsonb_agg(to_jsonb(af) || jsonb_build_object(
          'referrals', (
            SELECT coalesce(jsonb_agg(to_jsonb(ar) ORDER BY ar."createdAt", ar."id"), '[]'::jsonb)
            FROM "quicksystems"."affiliate_referrals" ar WHERE ar."affiliateId" = af."id"
          ),
          'payouts', (
            SELECT coalesce(jsonb_agg(to_jsonb(ap) ORDER BY ap."createdAt", ap."id"), '[]'::jsonb)
            FROM "quicksystems"."affiliate_payouts" ap WHERE ap."affiliateId" = af."id"
          )
        ) ORDER BY af."createdAt", af."id"), '[]'::jsonb)
        FROM "quicksystems"."affiliates" af WHERE af."sellerId" = ${userId}
      ),
      'affiliateOf', (
        SELECT coalesce(jsonb_agg(jsonb_build_object(
          'id', af."id",
          'name', af."name",
          'email', af."email",
          'code', af."code",
          'commissionPercent', af."commissionPercent",
          'active', af."active",
          'createdAt', af."createdAt",
          'referrals', (
            SELECT coalesce(jsonb_agg(jsonb_build_object(
              'source', ar."source",
              'commissionPercent', ar."commissionPercent",
              'currency', ar."currency",
              'amountMinor', ar."amountMinor",
              'refundedMinor', ar."refundedMinor",
              'reversed', ar."reversed",
              'paidMinor', ar."paidMinor",
              'paidAt', ar."paidAt",
              'createdAt', ar."createdAt"
            ) ORDER BY ar."createdAt", ar."id"), '[]'::jsonb)
            FROM "quicksystems"."affiliate_referrals" ar WHERE ar."affiliateId" = af."id"
          ),
          'payouts', (
            SELECT coalesce(jsonb_agg(jsonb_build_object(
              'currency', ap."currency",
              'amountMinor', ap."amountMinor",
              'note', ap."note",
              'createdAt', ap."createdAt"
            ) ORDER BY ap."createdAt", ap."id"), '[]'::jsonb)
            FROM "quicksystems"."affiliate_payouts" ap WHERE ap."affiliateId" = af."id"
          )
        ) ORDER BY af."createdAt", af."id"), '[]'::jsonb)
        FROM mine af
      ),
      'goals', (
        SELECT coalesce(jsonb_agg(to_jsonb(gl) - 'overlayToken' ORDER BY gl."createdAt", gl."id"), '[]'::jsonb)
        FROM "quicksystems"."goals" gl WHERE gl."ownerId" = ${userId}
      ),
      'tipSettings', (
        SELECT jsonb_build_object(
          'announcesToDiscord', ts."announceWebhookUrl" IS NOT NULL,
          'testAlertAt', ts."testAlertAt",
          'createdAt', ts."createdAt",
          'updatedAt', ts."updatedAt"
        )
        FROM "quicksystems"."tip_settings" ts WHERE ts."userId" = ${userId}
      ),
      'tipsReceived', (
        SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t."createdAt", t."id"), '[]'::jsonb)
        FROM "quicksystems"."tips" t WHERE t."sellerId" = ${userId}
      ),
      'tipsGiven', (
        SELECT coalesce(jsonb_agg(jsonb_build_object(
          'id', t."id",
          'guildId', s."guildId",
          'websiteId', s."websiteId",
          'itemName', s."itemName",
          'amount', s."amount",
          'currency', s."currency",
          'name', t."name",
          'message', t."message",
          'hidden', t."hidden",
          'refundedAt', s."refundedAt",
          'createdAt', t."createdAt"
        ) ORDER BY t."createdAt", t."id"), '[]'::jsonb)
        FROM "quicksystems"."tips" t
        JOIN "quicksystems"."sales" s ON s."id" = t."saleId", me
        WHERE s."discordUserId" = ANY (me."discordIds")
           OR (s."customerEmail" IS NOT NULL AND me."email" IS NOT NULL AND lower(s."customerEmail") = lower(me."email"))
      )
    ) AS "data"`);
  const data = rows[0]?.data;
  return data && typeof data === "object" ? data : {};
}
