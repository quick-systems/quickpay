/**
 * quickpay documentation content, driven into the shared DocsShell.
 */
export const DOCS = [
  {
    section: "Getting started",
    slug: "introduction",
    title: "Introduction",
    summary: "What quickpay is and how it moves money.",
    blocks: [
      { type: "p", text: "quickpay is the payment layer for Discord servers and websites. It handles checkout and payouts so you can sell Discord roles, digital goods and more without building any of it yourself." },
      { type: "p", text: "Every payment is created on the seller's own Stripe account. quickpay never holds a balance, so the money never passes through us, and Stripe pays out to the seller's bank automatically." },
      { type: "note", text: "Sign in with Discord, connect a Stripe account, and you can sell through a website checkout button or the Discord bot." },
    ],
  },
  {
    section: "Getting started",
    slug: "connect-stripe",
    title: "Connect Stripe",
    summary: "Set up payouts before selling.",
    blocks: [
      { type: "p", text: "Open Payouts in the dashboard and connect a Stripe account. Onboarding happens on Stripe - quickpay never sees your card details or API keys." },
      { type: "p", text: "Once Stripe reports your account as ready, you can take payments. If it shows in review, that is Stripe checking your details and usually clears within a day." },
    ],
  },
  {
    section: "Websites",
    slug: "add-website",
    title: "Add a website",
    summary: "Register a website to sell from.",
    blocks: [
      { type: "p", text: "Open Websites and add the full URL you sell from, including the protocol and the port if you use one - for example https://shop.example.com or http://localhost:3000. Buyers are only ever returned to this exact origin, which is what stops a checkout link redirecting them elsewhere." },
      { type: "note", text: "Missing a protocol defaults to https. Use the exact origin your page loads on, or the return after checkout falls back to it." },
    ],
  },
  {
    section: "Websites",
    slug: "checkout-buttons",
    title: "Checkout buttons",
    summary: "Create a button and embed it.",
    blocks: [
      { type: "p", text: "Each button is one thing you sell. Give it a name, a price and a currency, then copy its embed snippet into your page." },
      { type: "code", text: "<quickpay-checkout-button\n  website-id=\"web_...\"\n  checkout-button-id=\"btn_...\"\n></quickpay-checkout-button>\n<script src=\"https://quickpay.kotelek.dev/quickpay.v1.js\"></script>" },
      { type: "p", text: "When a visitor clicks the button, quickpay opens an embedded Stripe checkout in a modal. Nothing about your page layout has to change." },
      { type: "note", text: "The button renders disabled until your Stripe account can take payments, so you can place it before finishing onboarding." },
    ],
  },
  {
    section: "Websites",
    slug: "payment-webhooks",
    title: "Payment webhooks",
    summary: "Receive payment data on your own server.",
    blocks: [
      { type: "p", text: "Open a website and set a Payment webhook URL to have quickpay POST a signed event to your server the moment a payment completes or is refunded. This is how your backend grants the purchase - unlock an account, hand out a key, whatever you sell." },
      { type: "p", text: "Each request carries these headers:" },
      { type: "code", text: "X-Quickpay-Event: payment.completed\nX-Quickpay-Timestamp: 1758000000\nX-Quickpay-Signature: sha256=<hex>" },
      { type: "p", text: "The body is JSON. A payment.completed event looks like this:" },
      { type: "code", text: "{\n  \"id\": \"evt_...\",\n  \"event\": \"payment.completed\",\n  \"created\": 1758000000,\n  \"data\": {\n    \"sale_id\": \"...\",\n    \"website_id\": \"web_...\",\n    \"button_id\": \"btn_...\",\n    \"product\": \"VIP rank\",\n    \"amount\": 9.99,\n    \"currency\": \"USD\",\n    \"customer_email\": \"buyer@example.com\",\n    \"payment_intent\": \"pi_...\"\n  }\n}" },
      { type: "p", text: "Verify every request before trusting it. The signature is HMAC-SHA256 of `timestamp + \".\" + rawBody` using your signing secret (shown on the website page):" },
      { type: "code", text: "import crypto from \"crypto\";\n\nfunction verify(headers, rawBody, secret) {\n  const ts = headers[\"x-quickpay-timestamp\"];\n  const sig = headers[\"x-quickpay-signature\"];\n  const expected = \"sha256=\" + crypto\n    .createHmac(\"sha256\", secret)\n    .update(ts + \".\" + rawBody)\n    .digest(\"hex\");\n  return sig?.length === expected.length &&\n    crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));\n}" },
      { type: "note", text: "Read the raw request body for the check - re-serializing parsed JSON can change the bytes and break the signature. Respond 2xx quickly: quickpay times out after 5 seconds and does not retry, so keep your handler fast and idempotent (the same sale_id can arrive more than once)." },
      { type: "p", text: "A refund sends the same shape with event payment.refunded. Use Send test event on the website page to fire a signed test event at your endpoint." },
    ],
  },
  {
    section: "Discord bot",
    slug: "add-bot",
    title: "Add the bot",
    summary: "Sell inside a Discord server.",
    blocks: [
      { type: "p", text: "On the dashboard you see every server you can manage. For a server without the bot, click Add bot - Discord takes you through the invite and brings you straight back to the server's page." },
      { type: "note", text: "You need Manage Server or Administrator permission on a server for it to appear." },
    ],
  },
  {
    section: "Discord bot",
    slug: "guild-products",
    title: "Server products",
    summary: "Sell roles and items to members.",
    blocks: [
      { type: "p", text: "In a server, add products with a name and price, then choose what the buyer receives: a role to grant, a message the bot DMs them (a key, a download link, instructions), or both. When a member buys, the bot hands it out automatically once payment succeeds." },
      { type: "note", text: "For role grants, keep the quickpay bot's role above the role it hands out, or Discord won't let it assign it." },
      { type: "p", text: "Turn on sale notifications and paste a Discord webhook URL to get a message in a channel whenever something sells." },
    ],
  },
  {
    section: "Money",
    slug: "fees",
    title: "Fees",
    summary: "What quickpay costs.",
    blocks: [
      { type: "p", text: "quickpay is free to start and takes a percentage of each sale. Pro lowers that percentage rather than unlocking the ability to sell, so it pays for itself once you are selling enough that the saving beats the monthly price." },
      { type: "p", text: "Stripe charges its own processing fee, taken from your Stripe balance, since the payment is created on your account." },
    ],
  },
  {
    section: "Money",
    slug: "payouts",
    title: "Payouts",
    summary: "How you get paid.",
    blocks: [
      { type: "p", text: "Because payments land on your own Stripe account, Stripe pays you out to your bank on its normal schedule. There are no payout requests in quickpay and no waiting on us." },
      { type: "note", text: "You are the seller of record, so refunds and chargebacks are handled in your own Stripe dashboard." },
    ],
  },
];
