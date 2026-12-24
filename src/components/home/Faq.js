import FaqList from "@/components/home/FaqList";
import { CURRENCIES } from "@/lib/currencies";
import { msg } from "@/lib/i18n";
import { getT } from "@/lib/i18n-server";
import { DEFAULT_PLAN_CURRENCY, formatPlanAmount, planCatalog, PLAN_CURRENCIES } from "@/lib/plans";

// The homepage FAQ, one list for the page and for its FAQPage JSON-LD, so search results never say something the
// page does not. Each answer was checked against the code it describes: the connected account in stripe-connect.js,
// direct charges with an application fee in the checkout routes, refunds in refunds.js, signed deliveries in
// deliver-webhook.js and role subscriptions in role-subscription-checkout.js. Numbers come from plans.js and
// currencies.js at render time, so the answers follow the plan settings instead of repeating them. Answers stay
// plain text, which is what FAQPage expects, and each links to the docs page that goes deeper.
export const FAQ_ITEMS = Object.freeze([
  {
    id: "stripe-account",
    question: msg("Do I need a Stripe account?"),
    answer: msg(
      "Yes. Click Connect Stripe on Payouts and Stripe sets up an account in your name: you enter your business and bank details on Stripe and Stripe verifies them. quickpay never sees your bank details or API keys. You can sell as soon as Stripe accepts payments for the account."
    ),
    href: "/docs#connect-stripe",
  },
  {
    id: "money",
    question: msg("Who holds the money, and when am I paid?"),
    answer: msg(
      "You do. Every payment is made on your own Stripe account and you are the merchant of record, so quickpay never holds your money. Stripe pays out to your bank on the schedule set in your Stripe Dashboard. There are no payout requests in quickpay."
    ),
    href: "/docs#payouts",
  },
  {
    id: "fees",
    question: msg("What does quickpay charge, and what does Stripe charge?"),
    answer: msg(
      "quickpay takes a platform fee from each sale: {freeFee} on Free, {proFee} on Pro and {networkFee} on Network. Pro costs {proPrice} a month and Network {networkPrice}. Stripe charges its own processing fee on every payment, set by Stripe and the same on every plan. Your rate is shown on Payouts."
    ),
    href: "/docs#fees",
  },
  {
    id: "methods",
    question: msg("Which payment methods and currencies can buyers use?"),
    answer: msg(
      "Every checkout offers the payment methods that are on in your Stripe account, for example cards, Apple Pay, Google Pay, BLIK or iDEAL, and each buyer only sees the ones that fit the currency and their country. Prices can be set in {count} currencies: {codes}."
    ),
    href: "/docs#languages-currencies",
  },
  {
    id: "discord",
    question: msg("How does the Discord bot sell and deliver roles?"),
    answer: msg(
      "Add the bot to your server and create products in the dashboard. Members run /buy, pick a product and pay in Stripe Checkout. Once Stripe confirms the payment, the bot gives the role and sends a DM with any message or unique code you attached. Roles can be permanent or time limited, and the bot removes them when the time runs out or the payment is refunded. It only needs the Manage Roles permission."
    ),
    href: "/docs#roles",
  },
  {
    id: "webhooks",
    question: msg("How is delivery automated on my website?"),
    answer: msg(
      "Paste a checkout button into your page and buyers pay in an embedded Stripe checkout without leaving it. When a payment completes, is refunded or is disputed, quickpay sends a JSON event to your webhook URL, signed with HMAC-SHA256 and your website's own secret. Verify the signature, then deliver the order from your server. Failed deliveries are retried for about two days."
    ),
    href: "/docs#payment-webhooks",
  },
  {
    id: "refunds",
    question: msg("How do refunds and disputes work?"),
    answer: msg(
      "Refund a sale from Sales in quickpay, which returns the platform fee too, or from your Stripe Dashboard. A full refund takes back a role bought with it and sends a refund event to your website's webhook. You answer disputes in your Stripe Dashboard: while one is open, anything not yet delivered is held, and a lost dispute ends the order like a refund."
    ),
    href: "/docs#refunds-disputes",
  },
  {
    id: "subscriptions",
    question: msg("Can I sell subscriptions?"),
    answer: msg(
      "Yes, in Discord and on your website. A role subscription charges members every month or year on your own Stripe account, and the bot keeps the role while they pay. Website products can bill monthly or yearly too, with an optional free trial, and your server gets a webhook when access starts, renews or ends. Buyers manage or cancel in Stripe's customer portal."
    ),
    href: "/docs#role-subscriptions",
  },
  {
    id: "free-plan",
    question: msg("Is there a free plan?"),
    answer: msg(
      "Yes. Free has no monthly price: quickpay only takes {freeFee} of each sale, and covers one Discord server, one website and 25 active products. Checkout, delivery and refunds work the same on every plan. Pro and Network lower the fee and add more servers, websites and products, a team, longer sales charts, affiliates, API keys and more."
    ),
    href: "/docs#fees",
  },
]);

// A plan price in every currency it can be paid in, USD first as the default plan currency: "$12 / €12 / 49 PLN".
const pricesIn = (prices) => {
  const order = [DEFAULT_PLAN_CURRENCY, ...PLAN_CURRENCIES.filter((code) => code !== DEFAULT_PLAN_CURRENCY).reverse()];
  return order.map((code) => formatPlanAmount(prices[code], code)).join(" / ");
};

/** The questions with their answers in the page's language, the numbers filled in from the plan catalog. */
export function faqEntries(t, catalog = planCatalog()) {
  const vars = {
    freeFee: t.percent(catalog.BASIC.feePercent),
    proFee: t.percent(catalog.PRO.feePercent),
    networkFee: t.percent(catalog.NETWORK.feePercent),
    proPrice: pricesIn(catalog.PRO.prices),
    networkPrice: pricesIn(catalog.NETWORK.prices),
    count: CURRENCIES.length,
    codes: CURRENCIES.map((currency) => currency.code).join(", "),
  };
  return FAQ_ITEMS.map((item) => ({ id: item.id, href: item.href, question: t(item.question, vars), answer: t(item.answer, vars) }));
}

/** The same questions as a schema.org FAQPage, for the homepage to emit as JSON-LD. */
export function faqJsonLd(t, catalog = planCatalog()) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqEntries(t, catalog).map((entry) => ({
      "@type": "Question",
      name: entry.question,
      acceptedAnswer: { "@type": "Answer", text: entry.answer },
    })),
  };
}

export default async function Faq() {
  const t = await getT();
  return <FaqList items={faqEntries(t)} moreLabel={t("Read more in the docs")} />;
}
