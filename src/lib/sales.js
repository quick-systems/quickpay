/**
 * What counts as money the seller actually kept.
 *
 * A refunded sale is money that went back to the buyer, so it has no business
 * in an earnings total. The admin report already draws this line (see
 * `admin-stats.js`); the seller dashboard now draws it in the same place,
 * from the same predicate, so the two cannot disagree.
 *
 * Refunds are all-or-nothing today: `Sale.refundedAt` is a timestamp with no
 * companion amount, and the refund endpoint always refunds the full payment
 * intent. If partial refunds ever land, this is the spot that has to learn
 * about them.
 */
export const NOT_REFUNDED = { refundedAt: null };

/** Sales that earned the seller money: theirs, and not handed back. */
export function keptSales(sellerId) {
  return { sellerId, ...NOT_REFUNDED };
}
