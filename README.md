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

`node scripts/migrate.mjs --status` lists applied and pending migrations.

## Stripe webhooks

Point both Stripe event destinations at `/api/webhooks/stripe`, using their
separate signing secrets from `.env.example`:

| Destination | Events |
| --- | --- |
| Your account (`STRIPE_WEBHOOK_SECRET`) | `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `customer.subscription.updated`, `customer.subscription.deleted` |
| Connected accounts (`STRIPE_WEBHOOK_SECRET_CONNECT`) | `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `charge.refunded` |

Unpaid Checkout completions wait for delayed payment success before delivery.
Only platform subscriptions can change Pro membership. Refund requests show as
pending until Stripe confirms a full refund through the webhook; partial refunds
do not mark an entire sale refunded.

## Checks

```bash
npm test
npm run lint
npm run build
npm audit
```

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
