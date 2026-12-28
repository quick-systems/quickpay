<p align="center">
  <img alt="quickpay banner" src="img/banner.png">
</p>

<h1 align="center">quickpay</h1>

<p align="center">
  <strong>The payment layer for Discord servers and websites.</strong>
</p>

<p align="center">
  Sellers connect their own Stripe account, take payments through a Discord bot
  or an embeddable checkout button, and get paid out by Stripe directly.
  quickpay never holds a balance.
</p>

<p align="center">
  <a href="https://nextjs.org"><img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16-000?logo=next.js&logoColor=white"></a>
  <a href="https://react.dev"><img alt="React 19" src="https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=black"></a>
  <a href="https://prisma.io"><img alt="Prisma 7" src="https://img.shields.io/badge/Prisma-7-2d3748?logo=prisma&logoColor=white"></a>
  <a href="https://stripe.com/connect"><img alt="Stripe Connect" src="https://img.shields.io/badge/Stripe-Connect-635bff?logo=stripe&logoColor=white"></a>
  <a href="https://postgresql.org"><img alt="Postgres" src="https://img.shields.io/badge/Postgres-16-4169e1?logo=postgresql&logoColor=white"></a>
</p>

<p align="center">
  <a href="https://quickpay.kotelek.dev">Live site</a> &nbsp;&bull;&nbsp;
  <a href="https://quickpay.kotelek.dev/docs">Docs</a> &nbsp;&bull;&nbsp;
  <a href="https://status.kotelek.dev">Status</a> &nbsp;&bull;&nbsp;
  <a href="https://discord.gg/HJJtYx3jJT">Discord</a>
</p>

---

## What it is

quickpay is a Next.js app between sellers and Stripe. It:

1. **Onboards sellers onto Stripe Connect**, so payments are created on the
   seller's own account.
2. **Sells** products inside Discord servers and through checkout buttons
   embedded on any website.
3. **Delivers what was bought.** The Discord bot grants roles and DMs buyers;
   websites get a signed webhook.

quickpay never holds money. Stripe pays the seller's bank directly, so there is
no balance and no payout queue.

## How money moves

```
buyer ──pays──▶ Stripe (seller's connected account)
                   │
                   ├── application_fee_amount ──▶ quickpay platform account
                   ├── processing fee ──────────▶ Stripe
                   └── remainder ───────────────▶ seller's bank (Stripe payout)
                   │
                   └── webhook ─▶ quickpay records the sale
                                     ├─▶ Discord bot grants role + DMs buyer
                                     └─▶ signed webhook to the seller's backend
```

The sale is recorded from the **Stripe webhook**, never from the browser
returning to a success page. A buyer closing the tab cannot lose an order.

## Features

| | |
|---|---|
| **Discord shops** | Products that grant a role (permanent or for 1 to 3650 days), DM a message, hand out a unique code from a pool, or any mix. Per buyer limits, pause, duplicate. Buyers use `/buy` and `/purchases`. |
| **Role subscriptions** | Monthly or yearly memberships for a Discord role, billed by Stripe on the seller's account with the plan fee as `application_fee_percent`. The role follows the subscription, with a grace period for failed renewals. Buyers manage them in the seller's Stripe customer portal through `/subscriptions` or their DM; sellers see subscribers, MRR, cancel and refund. |
| **Website checkout** | One custom element plus one script tag renders an embedded Stripe checkout popup, with a published design per website. Products can bill once, monthly or yearly with a free trial, and track stock. Pro adds a quantity selector and scheduled publishing. Buttons take payments once the website's domain is verified with a DNS record. |
| **Product pages** | Any checkout button can also be a public page at `/p/<address>`, shared as a link or QR code, so selling needs no website. Same checkout, discount codes and webhook. |
| **Signed webhooks** | HMAC-SHA256 over `timestamp.body` on five `payment.*` events (completed, refunded, refund_failed, disputed, dispute_closed) and six `subscription.*` events, with retries, delivery history, replay, a test sender and secret rotation. Network adds up to four more endpoints per website, each with its own secret and event filter. |
| **Discount codes** | Percentage codes on Discord, websites and product pages on every plan. Fixed amounts, codes for chosen products and start dates come with Pro. Usage limits are optional. A use is held atomically when the checkout starts, so the last one cannot be double spent, and given back when the checkout expires unpaid or its delayed payment fails. |
| **Affiliates** | Referral links (`?ref=CODE`) and codes on website buttons and product pages, with commission tracked after discounts and refunds. Part of Pro and Network. Commission stays pending for a hold period (14 days by default), and self-referrals are flagged. quickpay never pays affiliates: the seller pays them and records the payout. Affiliates who sign in see their own sales and what they are owed. |
| **Tips and goals** | Pay what you want products on websites and in Discord with supporters' names and messages, fundraising goals that fill with paid sales, OBS overlays for tip alerts, goal bars and a supporters list, with a custom look on Pro, and tip announcements in a Discord channel. |
| **Payment methods** | Whatever Stripe offers on the seller's account for the buyer's country and currency: cards, Apple Pay, Google Pay, Link, BLIK, Przelewy24, iDEAL, Bancontact, EPS and more. No PayPal (Stripe does not offer it on direct charges) and no paysafecard (Stripe does not process it). |
| **Refunds and disputes** | One click refunds on the seller's connected account (the platform fee is returned when the payment carried one). Disputes hold undelivered goods; a lost dispute ends the order like a refund. |
| **Receipts and invoices** | Stripe receipts from the seller's account, Receipt and Invoice (PDF) buttons in the bot's DM, `receipt_url` and invoice links in website webhooks, optional Stripe invoices for buyers with VAT ID collection, credit notes on full and partial refunds, plan invoices and monthly platform fee documents with PDFs on the Account page. |
| **Payout ownership** | Each server has one payout account. The Discord server owner claims it, the payout account can hand it over with explicit acceptance, and every change is logged. |
| **Notifications** | Per event Discord channel messages for new sale, failed payment, checkout started, refund, disputes and payout changes. Pro adds low stock and sales milestones, and opt-in posts for website sales, refunds, disputes, subscriptions and milestones. |
| **Personalisation** | Bot design editor per server (presets, colors, style, images, 23 texts) and checkout popup editor per website, both with drafts, variants and live previews. |
| **19 languages** | The bot, payment pages, product and tip pages, goals and Stripe Checkout. You choose the language per server, per website and per product, and buyers can switch it on the page (`?lang=`). The homepage and the dashboard speak the same 19 languages; docs and landing pages are in English and Polish. The `qp_lang` cookie wins, then a Polish IP country, then the browser language. |
| **Guided setups** | Tips and goals, role subscriptions, product pages, discount codes, affiliates and the website embed each have a short setup in one dialog, with validation, defaults, a preview where it helps and what to share at the end. They open from the New menu, the overview or any page link with `?setup=`. A first-run checklist (connect Stripe, add a Discord server or a website, create the first product, share the link) ticks off from real data and can be hidden. |
| **Plans** | Start free. Lower fees as you grow. Free (`AccountType` `BASIC`, 5% per sale), Pro (49 PLN, 12 EUR or 12 USD a month, 1.5%) and Network (119 PLN, 29 EUR or 29 USD a month, 0%), shared with quickshop and paid in PLN, EUR or USD. In quickpay the plan also sets how many Discord servers, websites and active products a seller can add, team seats, chart length and tools such as affiliates, scheduled exports and API keys (see [Plans](#plans)). Shops, Pro themes and custom domains are quickshop features of the same plan, and Network adds priority support. Admins can grant Pro or Network, and a seller's individual fee rate overrides the plan's. |
| **Team access** | Up to 3 members on Pro and 15 on Network, with the Admin, Developer, Support and Viewer roles. Network adds custom permissions per member. |
| **Customers** | A view per buyer built from the seller's own sales, with data export and erasure. Pro adds notes, segments and CSV. |
| **REST API** | Read-only `/api/v1` for sales, products, subscriptions and usage, with scoped keys on Network and 120 requests a minute per key. |
| **13 currencies** | Including zero decimal JPY, handled correctly in Stripe's minor units. |
| **Data export and deletion** | Sales as CSV, on demand or on a schedule (Pro), the whole quickpay and quickshop account as JSON, and self service account deletion with blockers. |
| **Legal documents** | Terms, seller terms, data processing agreement, privacy and cookie policies in Polish and English at `/terms`, `/seller-terms`, `/dpa`, `/privacy` and `/cookies` (`?lang=en` for English), shared word for word with quickshop. Sellers accept the current versions before connecting Stripe, adding a website, claiming payouts or changing a paid plan, a banner asks again after a new version, and analytics load only after cookie consent. |

The seller and buyer documentation lives in [`src/content/docs.js`](src/content/docs.js) and is served at
[`/docs`](https://quickpay.kotelek.dev/docs); every page has its own address (`/docs#payment-webhooks`).

## Stack

- **Next.js 16** (App Router, React 19, Turbopack)
- **Tailwind CSS 4**, no component library and no CSS-in-JS
- **Prisma 7** on **Postgres**, in a shared `quicksystems` schema
- **NextAuth** with Discord OAuth and database sessions
- **Stripe**: Connect (direct charges plus application fees), Checkout, Billing

## Repository layout

```
img/banner.png       repo banner
prisma/
  migrations/        plain SQL, applied by scripts/migrate.mjs
  schema.prisma      shared with quickshop
scripts/             migrate.mjs and the operational scripts below
public/
  quickpay.v1.js     the embeddable checkout button widget
src/
  proxy.js           session gate for /dash and same-origin check for dashboard API calls
  app/
    api/             route handlers
      bot/           server to server, guarded by BOT_SECRET
      cron/          jobs called by Vercel Cron
      v1/            read-only REST API
      webhooks/      Stripe webhook, where sales are recorded
    dash/            the seller dashboard
    admin/           platform admin panel (ADMIN_PASSWORD)
    docs/            public documentation
    p/               public product pages
    pay/             the Discord checkout redirect page
    overlay/         OBS tip alerts, supporters list and goal bars
    discord-shop/, sell-digital-products/, website-checkout/, webhooks/, creators/   landing pages
  components/        UI, split into dash/ (with the guided setups in dash/setup/), personalise/, legal/, admin/, pay/, home/, docs/, seo/, i18n/, ui/ and shared
  content/           docs, the seller guide, the legal documents (legal-v2), the dashboard text in 18 languages (i18n) and the homepage in 17 more (site/), as data
  lib/               stripe, fees, currencies, auth, rate limiting, webhooks, bot theme and i18n
tests/               node:test suites, run with npm test
```

| Script | What it does |
|---|---|
| `node scripts/migrate.mjs [--status] [--reapply-changed] [--baseline]` | Applies pending migrations, or lists them. `--baseline` records pending migrations as applied without running them. See below. |
| `node scripts/refresh-subscription-status.mjs [--commit]` | Fills `stripeSubscriptionStatus` for Pro subscriptions stored before that column existed. Dry run without `--commit`. |
| `node scripts/stripe-webhook-reconcile.mjs --since <date> [--until <date>]` | Read only. Lists Stripe events (last 30 days at most) that quickpay did not record and says which to resend from the Stripe Dashboard. It does not check role or website subscription, invoice or `refund.*` events. |
| `DATABASE_URL=... node scripts/grant-admin-role.mjs <discord-user-id> [--role themes_admin] [--revoke] [--commit] [--yes-production]` | Grants or revokes an admin role in the shared database (Themes Admin lives in quickshop). Dry run without `--commit`. |
| `DATABASE_URL=... STORED_SECRETS_KEY=... node scripts/seal-stored-secrets.mjs [--commit] [--yes-production]` | Seals webhook secrets stored in plain text and re-seals them after a key rotation. Dry run without `--commit`. |
| `node scripts/sync-bot-theme.mjs` | Regenerates `quickpay-bot/src/theme.js` and `src/i18n.js` from `src/lib/bot-theme.js` and `src/lib/bot-i18n.js`. A test fails while they differ. |
| `npm run indexnow` | Submits the URLs of the live sitemap to IndexNow (Bing, Yandex, Seznam, Naver). Run it by hand after a deploy that changed pages; it is not part of the build. |
| `node scripts/import-legacy.mjs <dump.sql> [--commit] [--trust-owner-names]` | One-off import of the pre Stripe Connect data. Dry run without `--commit`. A website whose dump row has no owner id is skipped and listed, unless `--trust-owner-names` lets a unique display name decide its owner. |

## Running locally

```bash
npm install
cp .env.example .env      # then fill it in
node scripts/migrate.mjs  # apply migrations
npm run dev               # http://localhost:3000
```

Every environment variable is documented in [`.env.example`](.env.example), and a
test fails when the app reads a variable that is not there or the file lists one
nothing reads. You need at minimum a Postgres URL, a Discord OAuth app, and
Stripe test keys.

| Group | Variables | Notes |
|---|---|---|
| Database | `DATABASE_URL`, `DIRECT_URL`, `DATABASE_SSL`, `DATABASE_SSL_CA`, `DATABASE_POOL_MAX` | TLS rules under [Database TLS](#database-tls). Pool default 10. |
| Auth | `NEXTAUTH_URL`, `NEXTAUTH_SECRET` | `NEXTAUTH_URL` is also the base of every Stripe return URL. |
| Discord | `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `DISCORD_BOT_CLIENT_ID`, `DISCORD_BOT_PERMISSIONS` | Redirect URLs: `<NEXTAUTH_URL>/api/auth/callback/discord` on the OAuth app and `<NEXTAUTH_URL>/dash/guilds/added` on the bot application. |
| Stripe | `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_WEBHOOK_SECRET_CONNECT`, `STRIPE_CONNECT_APPLICATION_ID`, `STRIPE_PRO_PRICE_ID`, `STRIPE_PORTAL_CONFIG_ID` | See [Stripe webhooks](#stripe-webhooks), [Plans](#plans) and [Invoices and receipts](#invoices-and-receipts). |
| Plans | `PLAN_FEE_PERCENT_FREE` (5), `PLAN_FEE_PERCENT_PRO` (1.5), `PLAN_FEE_PERCENT_NETWORK` (0), `PLAN_PRICE_PRO_PLN` (49), `PLAN_PRICE_PRO_EUR` (12), `PLAN_PRICE_PRO_USD` (12), `PLAN_PRICE_NETWORK_PLN` (119), `PLAN_PRICE_NETWORK_EUR` (29), `PLAN_PRICE_NETWORK_USD` (29), `LEGACY_CUTOFF` | Keep them equal to quickshop's `NEXT_PUBLIC_PLAN_*`. A per-account `feePercentOverride` wins over every rate. |
| Issuer | `ISSUER_NAME`, `ISSUER_ADDRESS`, `ISSUER_VAT_NOTE`, `ISSUER_ACTIVITY_NOTE` | Printed on the platform's own documents. Empty uses the legal documents' name and address and the default VAT exemption and działalność nierejestrowana notes. |
| Cron | `CRON_SECRET` | Bearer secret Vercel Cron sends to `/api/cron/platform-fees`, `/api/cron/jobs` and `/api/cron/retries`. |
| Encryption | `DATA_ENCRYPTION_KEY`, `STORED_SECRETS_KEY`, `STORED_SECRETS_KEY_PREVIOUS` | The first encrypts export files and stored webhook bodies, the others seal webhook secrets in the database. |
| Admin | `ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET` | Empty password = `/admin` answers 404. |
| Income limit | `MINIMUM_WAGE_<year>` | Minimum wage in PLN for the quarterly limit on `/admin/income`. 2026 and 2027 are built in. |
| Bot | `BOT_SECRET` | Must equal the bot's `BOT_SECRET`. |
| quickshop | `QUICKSHOP_DISCORD_CLIENT_ID`, `QUICKSHOP_DISCORD_CLIENT_SECRET`, `NEXT_PUBLIC_QUICKSHOP_URL`, `GITHUB_OAUTH_CLIENT_ID`, `GITHUB_OAUTH_CLIENT_SECRET`, `THEME_TOKEN_KEY`, `THEME_TOKEN_KEY_PREVIOUS` | `NEXT_PUBLIC_QUICKSHOP_URL` links quickshop stores from the Account page. The rest are used by account deletion to revoke the quickshop grants. |

The embed script only talks to `https://quickpay.kotelek.dev` (or to
`http://localhost` / `127.0.0.1` when it is loaded from there), whatever host
serves it, so a page cannot point it at another API. Another deployment has to
change `DEFAULT_API` in `public/quickpay.v1.js`.

`node scripts/migrate.mjs --status` lists applied and pending migrations. An
applied migration whose file was edited afterwards shows as `changed`, `--status`
then exits 1, and a normal run refuses to apply anything while one exists. Once
a migration has reached a shared database, ship a correction as a new
migration. `--reapply-changed` re-runs edited migrations in order and records
their new checksums; use it only on scratch databases or for migrations that
were never deployed.

## Deploying

quickpay, quickshop and quickpay-bot share one database schema, so the order
matters:

1. Run `node scripts/migrate.mjs --status` against production. No migration may
   show as `changed`.
2. Set `DATABASE_SSL_CA` (see [Database TLS](#database-tls)).
3. Apply the migrations with `node scripts/migrate.mjs`.
4. Run `node scripts/refresh-subscription-status.mjs`, check its dry run, then
   run it again with `--commit`. It reads the status of every stored Pro
   subscription that predates `stripeSubscriptionStatus`, so accounts that
   cancelled Pro earlier are not blocked from deleting their account in
   quickshop.
5. Deploy quickpay and quickpay-bot together. quickpay holds every role
   delivery until the bot has synced the server's roles, and only the new bot
   syncs them (it does so for every server when it starts) and works through the
   revocation and DM queues.
6. Only then enable account deletion in quickshop. Deletion keeps a seller's
   Stripe account and checkout buttons, and the previous quickpay release does
   not check `deletedAt`, so while it is still live a deleted seller's website
   buttons would keep taking payments.

## Stripe webhooks

Point both Stripe event destinations at `/api/webhooks/stripe`, using their
separate signing secrets from `.env.example`:

| Destination | Events |
| --- | --- |
| Your account (`STRIPE_WEBHOOK_SECRET`) | `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `customer.subscription.updated`, `customer.subscription.deleted`, `charge.refunded` |
| Connected accounts (`STRIPE_WEBHOOK_SECRET_CONNECT`) | `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `charge.refunded`, `charge.dispute.created`, `charge.dispute.updated`, `charge.dispute.closed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.created`, `invoice.paid`, `invoice.payment_failed`, `refund.created`, `refund.updated`, `refund.failed`, `account.application.deauthorized` |

The `refund.*` events undo a refund that fails or is canceled after it was made.

`account.application.deauthorized` arrives when a seller deletes or disconnects their Stripe
account. The account is unlinked, so the dashboard asks them to connect Stripe again, and the
unpaid checkouts opened on it are closed.

`checkout.session.expired` and `checkout.session.async_payment_failed` release what an
unpaid checkout held: a unique code, a discount code use or website stock, each once.
Without them on the Connected accounts destination a discount use stays counted (a
reserved code is still freed when its hold runs out).

`STRIPE_CONNECT_APPLICATION_ID` is required. Sales are only recorded for
payments your Connect application created. While it is empty, checkouts answer
503 and sale events answer 500, so Stripe retries them once it is set.

A dispute holds anything not yet delivered for that order and notifies the
seller (the Disputes alert, on by default, and `payment.disputed` /
`payment.dispute_closed` website webhooks). Access already delivered stays until
the dispute closes. A lost dispute ends the order like a refund: its role is
removed, nothing more is delivered, and a delivered code is recorded as kept by
the buyer. A won dispute releases the hold. The hold is also enforced when the
bot confirms a delivery: `/api/bot/deliveries/complete` rechecks the dispute
under the sale's lock and answers 409 with `held` instead of marking a disputed
sale delivered, so a dispute that lands mid delivery never releases its code. A
lost dispute on a sale that was never confirmed is still queued for role
removal, so a role the bot added before the hold is taken back.

Payouts for a Discord server move only with explicit confirmation: the Discord
server owner can claim them, or the account that receives them can hand them to
someone who then accepts. Server managers can never move them. Every claim,
offer, cancel, accept, decline and expiry is written to `guild_payout_events`
in the same transaction as the change, both the previous and the new recipient
get a DM from the bot (queued in `user_notices`), and the server's webhook is
told as before. The last 20 changes show under Settings, Payouts for the
receiving account and the Discord server owner only.

Unpaid Checkout completions wait for delayed payment success before delivery.
Only platform subscriptions can change the plan. A plan checkout always
runs on the account's own Stripe customer and is refused while that customer
already has an active, trialing or past due subscription. If a second plan
subscription still gets paid (two checkout tabs), the webhook cancels it at once
without proration and refunds its latest paid invoice, once. Refund requests show as
pending until Stripe confirms a full refund through the webhook; partial refunds
do not mark an entire sale refunded.

## Role subscriptions

A role subscription product (`role_subscription_products`) sells a Discord role
per month, and optionally per year. `/buy` lists it next to the one-time
products; picking it starts Stripe Checkout in `subscription` mode on the
seller's connected account, with `subscription_data.application_fee_percent`
from `feePercentForUser` (plan or `feePercentOverride`) and metadata
`quickpay=role_subscription`. The Stripe product (`quickpay_<id>`) and its
prices (lookup key per product, interval, currency and amount) are created on
the seller's account on first use, so a new price only reaches new
subscribers. A returning buyer reuses their customer on that account.

`role_subscriptions` mirrors each Stripe subscription, and every paid invoice
becomes a `sales` row (`invoiceId` unique, `roleSubscriptionId`) delivered by
the bot through the usual queue, so refunds, disputes, receipts, credit notes,
platform fee documents and the CSV export work unchanged. The newest invoice's
sale holds the role until the period end plus three days for the renewal to be
charged, the exact period end once the subscription is set to cancel, the
current period start plus the product's grace period while `past_due`, and
now once it is `canceled`, `unpaid`, `incomplete_expired` or `paused`. Older
invoices never outlast it, and a refunded or lost newest invoice leaves nothing
covering the role until the next paid one. A renewal while the role is still
held is delivered with `silent: true`, so the bot confirms it without a DM.

Every Connect event re-reads the subscription from Stripe, so replays and out
of order events are harmless; subscriptions without our metadata or created by
another application are ignored. `invoice.created` moves a draft renewal to the
seller's current fee (`application_fee_percent` on the subscription and
`application_fee_amount` on the draft). Buyers open the seller's customer
portal from a bot button: `/api/bot/subscriptions/portal` checks the Discord
user and creates the session on the connected account, using a portal
configuration (`metadata.quickpay=role_subscriptions_v1`: payment method,
invoice history, cancel at period end) created once per account. Invoice PDFs
of subscription payments are only shown to buyers when Invoices for buyers is on.

## Invoices and receipts

| Money flow | Merchant | Documents |
|---|---|---|
| A buyer pays a website button or a Discord product | The seller's connected account (direct charge, `application_fee_amount` by plan) | Stripe's receipt from the seller's account when the seller turned on Successful payments. `payment.completed` carries `receipt_url`. With Invoices for buyers on, Checkout runs with `invoice_creation`, `tax_id_collection` and `billing_address_collection: required`, and the webhook adds `invoice_url` and `invoice_pdf`. |
| A seller refunds a sale | The seller's connected account | Stripe's refund receipt when the seller turned on Refunds. A credit note linking each refund (`creditNotes.create` with `refunds`) when the payment has an invoice, for refunds from quickpay and from the Stripe Dashboard. |
| A seller pays for Pro or Network | The platform account (Stripe Billing) | A Stripe invoice per payment, in the PLN, EUR or USD the seller chose at checkout. The checkout collects the billing address and, optionally, a company name and tax ID (`customer_update` keeps them on the customer). Account, BILLING lists invoices and credit notes with PDF links from the Stripe API. |
| A plan payment is refunded, fully or in part | The platform account | A credit note linking the refund: for duplicate subscriptions at once, for any other refund through the platform `charge.refunded` event. |
| Platform fees | The platform account (Stripe Invoicing) | One document per seller, month and currency, issued on the 2nd for the previous month and marked paid out of band, listing the fees per app. It is issued to the seller's fee customer, never to the billing customer, so plan credit is never spent on it. |
| Payouts, disputes | Stripe | Application fees and payouts also show in the seller's Stripe Dashboard. |

Invoices for buyers is a per seller choice stored on the connected account as
metadata `quicksystems_buyer_invoices=on`, so it needs no database column and is
shared with quickshop. Checkouts read it through a one minute cache that the
account status check warms; when Stripe cannot be read, the checkout goes ahead
without an invoice. Stripe charges the seller for each post-payment invoice.

Credit notes are best effort, for full refunds and for partial refunds made in
the Stripe Dashboard alike: a failure is logged and never fails a refund or a
webhook, and every credit note uses the idempotency key `credit-note:<refund id>`
after checking the invoice's existing credit notes, so retries and the two apps
never issue one twice. quickpay credits every platform invoice except those whose
subscription carries `app=quickshop`, which quickshop credits.

Settings that live in the Stripe Dashboard and not in code: the platform's
public business details, tax ID and invoice template, invoice numbering
(sequential across the account), customer emails (successful payments, refunds,
finalized invoices and credit notes), the Billing Portal's customer information,
and Stripe Tax registrations. Each seller sets the same on their own account.

## Payment methods

Checkouts never pass `payment_method_types`. Both the Discord checkout (hosted)
and the website checkout (embedded) run on the seller's connected account, so
Stripe offers the methods of that account's default payment method
configuration, which inherits the platform's configuration for connected
accounts, and shows each buyer the ones that fit the currency, amount and
country. Payouts, PAYMENT METHODS reads the same configuration
(`/api/stripe/payment-methods`) and links the seller to Settings, Payment methods
in their own Stripe Dashboard.

- Wallets and Link in the embedded checkout need the page's domain registered
  on the account that takes the payment. The website checkout registers the
  website's host on the seller's account (`paymentMethodDomains`, once per
  process and account, never failing a checkout).
- Bank and wallet pages send the buyer back to `return_url` even when they
  cancel, so it carries `quickpay=paid&quickpay_session={CHECKOUT_SESSION_ID}`
  and the embed script asks `GET /api/checkout-session` for the status before
  calling it paid. `quickpay=paid` stays for existing pages.
- Delayed methods (SEPA Direct Debit and similar) complete Checkout unpaid and
  are recorded and delivered on `checkout.session.async_payment_succeeded`.
- PayPal does not support direct charges, so it never appears.

Platform settings in the Stripe Dashboard, not in code:

| Where | What |
|---|---|
| Settings, Connect, Payment methods, Connected accounts, default configuration | Turn on by default the methods sellers should get: cards, Apple Pay, Google Pay, Link, BLIK, Przelewy24, iDEAL, Bancontact, EPS and any others. Leave delayed debits off unless you accept that they can be reversed after delivery. Expand a method to see how many accounts are eligible or missing information. |
| Same configuration, Account customization | Turn on "Allow connected accounts to customize their own payment methods from the Dashboard", so sellers can switch methods on from Payouts. Methods set to Blocked stay off for everyone. |
| Settings, Payment methods (the platform account) | BLIK also needs the `blik_payments` capability active on the platform account. |
| The same in a sandbox | Repeat the configuration in a sandbox before testing there. |

## Plans

Start free. Lower fees as you grow.

| | Free | Pro | Network |
|---|---|---|---|
| Platform fee per sale | 5% | 1.5% | 0% |
| Price a month | Nothing | 49 PLN, 12 EUR or 12 USD | 119 PLN, 29 EUR or 29 USD |
| Discord servers receiving payouts | 1 | 3 | Unlimited, fair use |
| Websites and product page shops | 1 | 5 | Unlimited, fair use |
| Active products in quickpay | 25 | 250 | Unlimited, fair use |
| quickshop shops | 1 | 5 | Unlimited, fair use |
| Team members in quickpay | No | 3 | 15 |
| Sales charts in quickpay and quickshop | 30 days | 90 days | 365 days |
| Webhook delivery history | 7 days | 30 days | 90 days |
| Webhook endpoints per website | 1 | 1 | 5 |
| REST API keys | No | No | 10 |
| Scheduled exports | No | 3 | 10 |
| Affiliates, scheduled promotions, advanced discounts, customer notes and segments, checkout branding, website notifications | No | Yes | Yes |
| Custom team permissions | No | No | Yes |
| Pro themes and a custom domain in quickshop | No | Yes | Yes |
| Priority support | No | No | Yes |

Limits only refuse the next resource: after a downgrade everything a seller
already has keeps selling, and switched off products do not count. Network is
unlimited under fair use, capped at 100 Discord servers, 100 websites, 100 shops
and 5000 active products. Checkout, delivery, refunds and disputes work the same
on every plan. `/dash/usage` shows the limits and what is used. The limits live
in `src/lib/plans.js` and `src/lib/plan-features.js`. The fees and prices are
defaults that the `PLAN_*` variables override.

Free, Pro and Network are one plan shared with quickshop, stored in
`users.accountType` (`BASIC`, `PRO`, `NETWORK`). `src/lib/plans.js` holds the
fees, prices and limits and is identical in quickshop apart from the variable
names. Checkout creates a monthly price per plan and currency on first use
(lookup keys `quicksystems_{pro,network}_monthly_{pln,eur,usd}`, products
`quicksystems_pro` and `quicksystems_network`). Subscriptions on the Pro prices
sold before Network (`quickpay_pro_monthly`, `quickshop_pro_monthly`,
`STRIPE_PRO_PRICE_ID`, or any subscription carrying our `userId`) stay Pro.
Switching between Pro and Network opens Stripe's confirmation page
(`subscription_update_confirm`), which shows the prorated amount and charges it
at once; cancelling stays in the billing portal, at the end of the period.
A subscription's currency cannot change, so a seller who wants another currency
cancels and subscribes again.

An admin can grant Pro or Network on `/admin`, with an optional last day and a
required note (`users.grantedPlan`, `grantedPlanUntil`, `grantedPlanNote`, see
`src/lib/plan-grants.js`). A seller gets the higher of the subscription plan and
an unexpired grant, fee included, in both apps. A per-account
`feePercentOverride` still wins over the fee of either. When a grant covers the
subscription plan, Account shows the grant as the plan. Checkout and plan
switches refuse a plan that a grant with no end date already gives, and a paid
subscription such a grant makes pointless gets a notice with a button to
Stripe's own cancel page.

The billing portal uses the configuration in `STRIPE_PORTAL_CONFIG_ID` while it
is active; when the variable is empty or points at a configuration that no
longer exists, a managed one is reused or created.

## Issuer of platform documents

Plan invoices, platform fee documents and their credit notes are issued by the
operator named in the legal documents (`src/content/legal-v2/owner.js`), who runs
a działalność nierejestrowana without a VAT number. They never charge or show
VAT: no Stripe Tax, no tax rates, no tax ID. `src/lib/issuer.js` puts the issuer
line, the exemption note (art. 113 ust. 1 ustawy o VAT) and the działalność
nierejestrowana line on the invoice footer of the billing and fee customers, on
every fee document, and in the memo of platform credit notes. `ISSUER_*`
overrides each line.

## Monthly platform fee documents

Vercel Cron (`vercel.json`) calls `GET /api/cron/platform-fees` at 06:00 UTC on
the 2nd, 3rd and 4th of each month with `Bearer $CRON_SECRET`. The run lists the
previous month's application fees (Warsaw time), takes off fee refunds, finds
the app of each payment in `orders` (quickshop) or `sales` (quickpay), and gives
each seller one Stripe invoice per currency, with a line per app. The invoice is
finalised and paid out of band (`invoices.pay` with `paid_out_of_band`), because
the fees were already collected; Stripe Invoicing charges nothing for invoices
marked paid outside Stripe. Each step resumes where an earlier run stopped, and
an invoice with the same period and currency in its metadata is never made
twice. Later fee refunds are not reflected on a document already issued.

The invoices go on a fee customer, a second Stripe customer per seller, never on
the billing customer (`users.stripeCustomerId`, created when missing) that holds
the plan subscription. Stripe applies a customer's credit balance to the next
invoice it finalises, so a fee document on the billing customer would use up
credit from a plan switch. The billing customer's metadata
`quicksystems_fee_customer` holds the fee customer's id, and the fee customer's
metadata holds `userId` and `quicksystems_billing_customer`. Every run copies the
billing customer's name, email, address, preferred locales and tax IDs onto the
fee customer and sets the issuer footer. A seller whose billing customer was
deleted is skipped and logged. Billing history in both apps lists the invoices
and credit notes of both customers, newest first.

## Income record

`/admin/income` is the owner's uproszczona ewidencja sprzedaży, read only from
the platform Stripe account, one quarter at a time (Warsaw time):

- paid plan invoices, on the day they were issued or paid, whichever came
  first, less any credit applied before payment;
- application fees on the day of the sale, and fee refunds on the day they were
  made, as negative entries;
- the part of a credit note given back after payment, on its date, as a
  negative entry.

The monthly platform fee documents and their credit notes are left out: they
document the same application fees, which would otherwise count twice. The app
of a fee comes from `orders` (quickshop) or `sales` (quickpay); the Pro and
Network plans count for both apps.

Amounts in other currencies use the NBP table A average rate of the last
business day before the income day (weekends and Polish public holidays are
skipped, and a day without a table steps back further), rounded half up to the
grosz. Rates are kept in memory and in the Next fetch cache, since a published
rate never changes. When NBP does not answer, the entries show "No rate yet",
the totals leave them out and the CSV export answers 503 until it does.

The quarterly limit of a działalność nierejestrowana is 225% of the minimum
wage: 10,813.50 PLN in 2026 (4806 PLN, Dz.U. 2025 poz. 1242) and 11,137.50 PLN
in 2027 (4950 PLN, Dz.U. 2026 poz. 1213). `MINIMUM_WAGE_<year>` adds or corrects
a year. The page and the admin home warn from 80% and again at 100%, with the day
the running total went over. `GET /api/admin/income/export?period=2026-Q4` (or a
month, `2026-11`) downloads the record as CSV with semicolons and decimal commas,
with the rate, table number, PLN amount and running total of every entry.

## Database TLS

Every database host except `localhost`, `127.0.0.1` and `::1` is reached over
TLS with full certificate and hostname verification, whatever `sslmode` the URL
names. Supabase certificates chain to Supabase's own CA, not a public root, so
`DATABASE_SSL_CA` must be set before deploying, or every Prisma and
`scripts/migrate.mjs` connection fails. It takes the PEM text itself (literal
`\n` between lines is fine, which is how it is pasted on Vercel) or the path to a
PEM file, the same as quickshop. `DATABASE_SSL=disable` turns TLS off on a
trusted private network.

## Monitoring

`GET /api/health` answers 200 `{"status":"ok"}` when a `SELECT 1` against the
database finishes within about 2 seconds, and 503 `{"status":"degraded"}`
otherwise. It never returns versions, settings or error details, and it is never
cached. Point any external HTTP uptime monitor at it (for example every minute,
alerting on anything but 200), and use the Vercel runtime logs for errors.

The public status page at [status.kotelek.dev](https://status.kotelek.dev)
([xKotelek/status](https://github.com/xKotelek/status)) checks quickpay, this
endpoint and quickshop every five minutes.

## Background jobs

Webhook retries and scheduled exports run after the bot's queue poll and from
Vercel Cron at `/api/cron/retries` every 5 minutes. `/api/cron/jobs` runs daily
at 05:15 UTC, catches up, deletes expired data and reads back subscription
checkouts whose webhooks never arrived. `/api/cron/platform-fees` issues the
monthly platform fee documents.

## Checks

```bash
npm test
npm run lint
npm run build
npm audit
```

The legal documents in `src/content/legal-v2` must stay byte-identical to
quickshop's, which a test checks. A document whose status is not `FINAL`, or
whose text still contains `OWNER CONFIRMATION REQUIRED`, fails the tests and
`npm run build`, so an unfinished edit cannot ship.

The `*-pg` and integration suites run against a real Postgres only when
`QUICKPAY_TEST_DATABASE_URL` (migrations, payout events, dispute holds, plugin
keys, theme palettes, webhook reconcile, admin roles, legacy import, stored
secrets, refund lifecycle, webhook deliveries and endpoints, website
subscriptions, scheduled exports, team access) or `QP_TEST_DATABASE_URL`
(account deletion and data export, creation guards, legal acceptances, theme
export, product stock, customers, sales milestones, deletion guards and cleanup)
points at a local scratch database with every migration applied.
They refuse any non-local host and are skipped when the variable is unset.

The payment tests isolate Stripe, database and notification services and verify
real Stripe signature validation with local test secrets. They do not make live
payments. Before deploying payment changes, also exercise a successful payment,
delayed payment, refund, a Pro or Network subscription and a switch between them in a Stripe sandbox.

The dependency overrides pin `deepmerge-ts` under `@prisma/config`, `mysql2`
under `prisma`, and `postcss`, `fast-uri`, `brace-expansion` and `effect` to
patched versions. Keep Prisma schema validation, client generation and the production build
passing when changing them.

## The quick systems family

| Repo | What |
|---|---|
| [**quickpay**](https://github.com/quick-systems/quickpay) | This repo. Payments for Discord servers and websites. |
| [**quickpay-bot**](https://github.com/quick-systems/quickpay-bot) | The Discord bot. A thin client over this app's `/api/bot/*` routes, holding no Stripe keys and no database access. |
| [**quickshop**](https://github.com/quick-systems/quickshop) | A ready made storefront for Minecraft servers, built on the same database and the same Stripe Connect plumbing. |
| [**minecraft-plugin**](https://github.com/quick-systems/minecraft-plugin) | The plugin for Spigot, Paper, Folia and Velocity that delivers paid quickshop orders in game. |
| [**quickshop-themes**](https://github.com/quick-systems/quickshop-themes) | Community CSS themes for quickshop storefronts. |

## License

Proprietary. Copyright 2024 to 2026 [xKotelek](https://kotelek.dev). All rights
reserved.
