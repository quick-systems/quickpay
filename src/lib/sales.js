export const NOT_REFUNDED = { refundedAt: null };

/** Sales that earned the seller money: theirs, and not handed back. */
export function keptSales(sellerId) {
  return { sellerId, ...NOT_REFUNDED };
}
