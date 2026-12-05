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
  <a href="https://discord.gg/HJJtYx3jJT">Discord</a>
</p>

---

## What it is

quickpay is a Next.js app that sits between a seller and Stripe. It does three
things and refuses to do a fourth:

1. **Onboards sellers onto Stripe Connect** so payments are created on *their*
   account, not ours.
2. **Sells things.** Products inside a Discord server, or checkout buttons
   embedded on any website.
3. **Delivers what was bought.** The Discord bot grants roles and DMs buyers,
   and websites get a signed webhook.

The fourth thing, holding money, is deliberately not built. Stripe pays the
seller's bank directly, so there is no balance, no payout queue, and no custody
risk.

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
| **Discord shops** | Products with a price, a role to grant and a DM delivery message. Buyers use `/buy`. |
| **Website checkout** | One custom element plus one script tag renders an embedded Stripe checkout modal. |
| **Signed webhooks** | HMAC-SHA256 over `timestamp.body` on `payment.completed` and `payment.refunded`, with a test sender in the dashboard. |
| **Discount codes** | Percentage off with usage limits. The last redemption is claimed atomically, so it cannot be double spent. |
| **Refunds** | One click, on the seller's connected account, application fee returned. |
| **Notifications** | Per event Discord channel messages for checkout started, sale, failure and refund. |
| **Plans** | Free takes a per sale cut. Pro is a flat monthly subscription that removes it. |
| **13 currencies** | Including zero decimal JPY, handled correctly in Stripe's minor units. |
| **Data export** | Sales as CSV, the whole account as JSON. |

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
scripts/migrate.mjs  migration runner (apply / --status)
public/
  quickpay.v1.js     the embeddable checkout button widget
src/
  app/
    api/             route handlers
      bot/           server to server, guarded by BOT_SECRET
      webhooks/      Stripe webhook, where sales are recorded
    dash/            the seller dashboard, auth gated by middleware
    docs/            public documentation
  components/        UI, split into dash/ and shared
  content/           docs, terms and privacy copy as data
  lib/               stripe, fees, currencies, auth, rate limiting, webhooks
```

## Running locally

```bash
npm install
cp .env.example .env      # then fill it in
node scripts/migrate.mjs  # apply migrations
npm run dev               # http://localhost:3000
```

Every environment variable is documented in [`.env.example`](.env.example). You
need at minimum a Postgres URL, a Discord OAuth app, and Stripe test keys.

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
2. Set `DATABASE_SSL_CA` (the TLS rules are under Stripe webhooks below).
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
| Your account (`STRIPE_WEBHOOK_SECRET`) | `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `customer.subscription.updated`, `customer.subscription.deleted` |
| Connected accounts (`STRIPE_WEBHOOK_SECRET_CONNECT`) | `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `charge.refunded`, `charge.dispute.created`, `charge.dispute.updated`, `charge.dispute.closed` |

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

Every database host except `localhost`, `127.0.0.1` and `::1` is reached over
TLS with full certificate and hostname verification, whatever `sslmode` the URL
names. Supabase certificates chain to Supabase's own CA, not a public root, so
`DATABASE_SSL_CA` must be set before deploying, or every Prisma and
`scripts/migrate.mjs` connection fails. It takes the PEM text itself (literal
`\n` between lines is fine, which is how it is pasted on Vercel) or the path to a
PEM file, the same as quickshop. `DATABASE_SSL=disable` turns TLS off on a
trusted private network.

Unpaid Checkout completions wait for delayed payment success before delivery.
Only platform subscriptions can change Pro membership. A Pro checkout always
runs on the account's own Stripe customer and is refused while that customer
already has an active, trialing or past due subscription. If a second Pro
subscription still gets paid (two checkout tabs), the webhook cancels it at once
without proration and refunds its latest paid invoice, once. Refund requests show as
pending until Stripe confirms a full refund through the webhook; partial refunds
do not mark an entire sale refunded.

## Monitoring

`GET /api/health` answers 200 `{"status":"ok"}` when a `SELECT 1` against the
database finishes within about 2 seconds, and 503 `{"status":"degraded"}`
otherwise. It never returns versions, settings or error details, and it is never
cached. Point any external HTTP uptime monitor at it (for example every minute,
alerting on anything but 200), and use the Vercel runtime logs for errors.

## Checks

```bash
npm test
npm run lint
npm run build
npm audit
```

`tests/payout-events-pg.test.mjs` runs against a real Postgres only when
`QUICKPAY_TEST_DATABASE_URL` points at a local scratch database with the
migrations applied; it is skipped otherwise.

The payment tests isolate Stripe, database and notification services and verify
real Stripe signature validation with local test secrets. They do not make live
payments. Before deploying payment changes, also exercise a successful payment,
delayed payment, refund, and Pro subscription in a Stripe sandbox.

The dependency overrides for `@prisma/config` → `deepmerge-ts` and `prisma` →
`mysql2` select security fixes pending upstream dependency updates. Keep Prisma
schema validation, client generation and the production build passing when
changing them.

## The quick systems family

| Repo | What |
|---|---|
| [**quickpay**](https://github.com/quick-systems/quickpay) | This repo. Payments for Discord servers and websites. |
| [**quickpay-bot**](https://github.com/quick-systems/quickpay-bot) | The Discord bot. A thin client over this app's `/api/bot/*` routes, holding no Stripe keys and no database access. |
| [**quickshop**](https://github.com/quick-systems/quickshop) | A ready made storefront for Minecraft servers, built on the same database and the same Stripe Connect plumbing. |
| [**minecraft-plugin**](https://github.com/quick-systems/minecraft-plugin) | The Spigot plugin that delivers paid quickshop orders in game. |
| [**quickshop-themes**](https://github.com/quick-systems/quickshop-themes) | Community CSS themes for quickshop storefronts. |

## License

Proprietary. Copyright 2024 to 2026 [xKotelek](https://kotelek.dev). All rights
reserved.
