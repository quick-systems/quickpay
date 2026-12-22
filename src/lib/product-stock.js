import { HOLD_GRACE_MS, HOLD_SECONDS } from "@/lib/discounts";

// Stock for website products, without overselling. A checkout about to be created holds its units first; Stripe's
// verified webhook turns the hold into a sale, and an expired or failed checkout gives the units back.
//
// checkout_buttons.stockTaken counts the units sold or held. Every change to it is one SQL statement that also
// changes the hold, so the two never disagree: taking units is a conditional UPDATE (it only matches while
// stockLimit - stockTaken still covers the quantity) joined with the INSERT of the hold. Postgres re-checks that
// condition on the latest row after waiting for a concurrent update, so concurrent checkouts can never take more
// than the stock, and no connection waits on a lock between round trips.
//
// Holds follow the discount code holds in lib/commerce.js: the same lifetime, the same Stripe session expiry, and
// delayed payment methods keep them until Stripe says how the payment ended. A hold whose checkout never reported
// back is released once it expires: before every new hold on its product, and by the background jobs' sweep.

export const STOCK_HOLD_MS = HOLD_SECONDS * 1000 + HOLD_GRACE_MS;

/** Units still free for a product with tracked stock, or null when its stock is unlimited. */
export function stockLeft(button) {
  if (button?.stockLimit === null || button?.stockLimit === undefined) return null;
  return Math.max(0, button.stockLimit - (Number(button.stockTaken) || 0));
}

/** Sold and live held units for many products at once, for the dashboard: { [buttonId]: { sold, held } }. */
export async function stockByButton(db, buttonIds, now = new Date()) {
  const out = {};
  if (!buttonIds.length) return out;
  const rows = await db.buttonStockHold.groupBy({
    by: ["buttonId", "status"],
    where: { buttonId: { in: buttonIds }, OR: [{ status: "sold" }, { status: "held", expiresAt: { gt: now } }] },
    _sum: { quantity: true },
  });
  for (const row of rows) {
    const entry = (out[row.buttonId] ??= { sold: 0, held: 0 });
    entry[row.status === "sold" ? "sold" : "held"] += Number(row._sum?.quantity ?? 0);
  }
  return out;
}

/**
 * Releases holds past their expiry, for one product or (buttonId null) all of them, and gives their units back in
 * the same statement. Returns how many holds were released.
 */
export async function releaseStaleHolds(db, buttonId = null, now = new Date()) {
  const rows = buttonId
    ? await db.$queryRaw`
        WITH freed AS (
          UPDATE "quicksystems"."button_stock_holds" SET "status" = 'released', "updatedAt" = now()
          WHERE "status" = 'held' AND "expiresAt" <= ${now} AND "buttonId" = ${buttonId}
          RETURNING "buttonId", "quantity"
        ), totals AS (
          SELECT "buttonId", sum("quantity")::int AS units FROM freed GROUP BY 1
        ), returned AS (
          UPDATE "quicksystems"."checkout_buttons" AS b SET "stockTaken" = GREATEST(0, b."stockTaken" - totals.units)
          FROM totals WHERE b."id" = totals."buttonId" RETURNING b."id"
        )
        SELECT count(*)::int AS released FROM freed`
    : await db.$queryRaw`
        WITH freed AS (
          UPDATE "quicksystems"."button_stock_holds" SET "status" = 'released', "updatedAt" = now()
          WHERE "status" = 'held' AND "expiresAt" <= ${now}
          RETURNING "buttonId", "quantity"
        ), totals AS (
          SELECT "buttonId", sum("quantity")::int AS units FROM freed GROUP BY 1
        ), returned AS (
          UPDATE "quicksystems"."checkout_buttons" AS b SET "stockTaken" = GREATEST(0, b."stockTaken" - totals.units)
          FROM totals WHERE b."id" = totals."buttonId" RETURNING b."id"
        )
        SELECT count(*)::int AS released FROM freed`;
  return Number(rows?.[0]?.released ?? 0);
}

/**
 * Holds `quantity` units of a product for a checkout about to be created. Returns { hold: id } when the units were
 * taken, { hold: null } when the product does not track stock, or { soldOut: true, left } when they are not there.
 */
export async function holdStock(db, buttonId, quantity, now = new Date()) {
  await releaseStaleHolds(db, buttonId, now);
  const sessionId = `pending_${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  const expiresAt = new Date(now.getTime() + STOCK_HOLD_MS);
  const rows = await db.$queryRaw`
    WITH taken AS (
      UPDATE "quicksystems"."checkout_buttons" SET "stockTaken" = "stockTaken" + ${quantity}::int
      WHERE "id" = ${buttonId} AND "stockLimit" IS NOT NULL AND "stockLimit" - "stockTaken" >= ${quantity}::int
      RETURNING "id"
    )
    INSERT INTO "quicksystems"."button_stock_holds" ("buttonId", "sessionId", "quantity", "expiresAt", "updatedAt")
    SELECT "id", ${sessionId}, ${quantity}::int, ${expiresAt}, now() FROM taken
    RETURNING "id"`;
  if (rows?.[0]?.id) return { hold: rows[0].id };
  const button = await db.checkoutButton.findUnique({ where: { id: buttonId }, select: { stockLimit: true, stockTaken: true } });
  if (!button) return { soldOut: true, left: 0 };
  if (button.stockLimit === null || button.stockLimit === undefined) return { hold: null };
  return { soldOut: true, left: stockLeft(button) };
}

/** Ties a hold to the Stripe checkout it was taken for. */
export const attachStockHold = (db, holdId, sessionId) =>
  db.buttonStockHold.update({ where: { id: holdId }, data: { sessionId }, select: { id: true } });

/** Gives the units back when the checkout could not be created. */
export async function dropStockHold(db, holdId) {
  return db.$executeRaw`
    WITH gone AS (
      DELETE FROM "quicksystems"."button_stock_holds" WHERE "id" = ${holdId} AND "status" = 'held' RETURNING "buttonId", "quantity"
    )
    UPDATE "quicksystems"."checkout_buttons" AS b SET "stockTaken" = GREATEST(0, b."stockTaken" - gone."quantity")
    FROM gone WHERE b."id" = gone."buttonId"`;
}

/**
 * The checkout was paid: its units are sold. Idempotent. A hold that was released (it went stale while a slow
 * payment finished) is still marked sold and its units taken again, because the buyer paid and the sale is real.
 * Returns how many holds became sold.
 */
export async function markStockSold(db, sessionId) {
  const rows = await db.$queryRaw`
    WITH before AS (
      SELECT "id", "status" FROM "quicksystems"."button_stock_holds"
      WHERE "sessionId" = ${sessionId} AND "status" IN ('held', 'released') FOR UPDATE
    ), sold AS (
      UPDATE "quicksystems"."button_stock_holds" AS h SET "status" = 'sold', "updatedAt" = now()
      FROM before WHERE h."id" = before."id" AND h."status" = before."status"
      RETURNING h."buttonId", h."quantity", before."status" AS was
    ), retaken AS (
      UPDATE "quicksystems"."checkout_buttons" AS b SET "stockTaken" = b."stockTaken" + sold."quantity"
      FROM sold WHERE b."id" = sold."buttonId" AND sold.was = 'released' RETURNING b."id"
    )
    SELECT count(*)::int AS sold FROM sold`;
  return Number(rows?.[0]?.sold ?? 0);
}

/** The checkout expired or its payment failed: its units are free again. Returns how many holds were released. */
export async function releaseStockHold(db, sessionId) {
  const rows = await db.$queryRaw`
    WITH freed AS (
      UPDATE "quicksystems"."button_stock_holds" SET "status" = 'released', "updatedAt" = now()
      WHERE "sessionId" = ${sessionId} AND "status" = 'held'
      RETURNING "buttonId", "quantity"
    ), returned AS (
      UPDATE "quicksystems"."checkout_buttons" AS b SET "stockTaken" = GREATEST(0, b."stockTaken" - freed."quantity")
      FROM freed WHERE b."id" = freed."buttonId" RETURNING b."id"
    )
    SELECT count(*)::int AS released FROM freed`;
  return Number(rows?.[0]?.released ?? 0);
}

/** A delayed payment method can take days; keep the units until Stripe says how it ended. */
export const extendStockHold = (db, sessionId, until) =>
  db.buttonStockHold.updateMany({ where: { sessionId, status: "held" }, data: { expiresAt: until } });

/** Releases every hold past its expiry whose checkout never reported back. */
export const sweepStockHolds = (db, now = new Date()) => releaseStaleHolds(db, null, now);

/** The checkout metadata that tells the webhook a session holds stock and for how many units. */
export function stockMetadata({ quantity = 1, held = false }) {
  return { ...(quantity > 1 ? { quantity: String(quantity) } : {}), ...(held ? { stock_hold: "1" } : {}) };
}

/** The quantity a recorded website sale was bought in, from the checkout metadata quickpay itself set. */
export function saleQuantity(meta) {
  const quantity = Number(meta?.quantity);
  return Number.isInteger(quantity) && quantity >= 1 && quantity <= 1000 ? quantity : 1;
}
