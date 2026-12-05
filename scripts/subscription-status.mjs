const SCHEMA = "quicksystems";

export async function usersMissingStatus(client) {
  const { rows } = await client.query(
    `SELECT "id", "stripeSubscriptionId" FROM "${SCHEMA}"."users"
     WHERE "stripeSubscriptionId" IS NOT NULL AND "stripeSubscriptionStatus" IS NULL AND "deletedAt" IS NULL
     ORDER BY "id"`
  );
  return rows;
}

export async function fillMissingStatuses(client, stripe, { commit = false, log = console.log } = {}) {
  const summary = { checked: 0, updated: 0, failed: 0, statuses: {} };
  for (const row of await usersMissingStatus(client)) {
    summary.checked += 1;
    let sub;
    try {
      sub = await stripe.subscriptions.retrieve(row.stripeSubscriptionId);
    } catch (error) {
      summary.failed += 1;
      log(`user ${row.id}: could not read ${row.stripeSubscriptionId} (${error?.code || error?.message || error})`);
      continue;
    }
    if (sub?.id !== row.stripeSubscriptionId || typeof sub.status !== "string") {
      summary.failed += 1;
      log(`user ${row.id}: Stripe returned no status for ${row.stripeSubscriptionId}`);
      continue;
    }
    const status = sub.status.slice(0, 64);
    summary.statuses[status] = (summary.statuses[status] ?? 0) + 1;
    if (!commit) continue;
    const result = await client.query(
      `UPDATE "${SCHEMA}"."users" SET "stripeSubscriptionStatus" = $1
       WHERE "id" = $2 AND "stripeSubscriptionId" = $3 AND "stripeSubscriptionStatus" IS NULL AND "deletedAt" IS NULL`,
      [status, row.id, row.stripeSubscriptionId]
    );
    summary.updated += result.rowCount ?? 0;
  }
  return summary;
}
