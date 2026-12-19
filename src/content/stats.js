import { CURRENCIES } from "@/lib/currencies";
import { planCatalog } from "@/lib/plans";

// Product facts for the landing page, read from the code so they change with it. Ways to sell: Discord /buy,
// website checkout buttons, product pages, role subscriptions and tips. Checkouts are direct charges on the
// seller's own Stripe account, so quickpay holds no seller money. No usage counts and no hand-set numbers.
export const facts = [
  { key: "currencies", value: CURRENCIES.length },
  { key: "waysToSell", value: 5 },
  { key: "topPlanFee", value: planCatalog().NETWORK.feePercent, suffix: "%" },
  { key: "heldBalance", value: 0 },
];
