export const PAY_LINK_RETENTION_DAYS = 30;

export async function pruneExpired(db) {
  await db.$executeRaw`DELETE FROM "quicksystems"."rate_limits" WHERE "resetAt" < now() - interval '1 hour'`;
  await db.$executeRaw`DELETE FROM "quicksystems"."sessions" WHERE "expires" < now()`;
  await db.$executeRaw`
    DELETE FROM "quicksystems"."pay_links"
    WHERE "expiresAt" < now() - make_interval(days => ${PAY_LINK_RETENTION_DAYS})
      AND ("discountCodeId" IS NULL OR "discountReleased" OR "status" = 'EXPIRED')`;
}
