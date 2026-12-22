# Shared plan contract (quickpay and quickshop)

quickpay and quickshop sell one subscription. Both apps read the same plan catalog from `src/lib/plans.js`, which must
stay byte-identical from `export const PLAN_IDS` to the end of the file in both repositories (`tests/plan-limits.test.mjs`
and quickshop's `tests/plans.test.mjs` compare them). The `PLAN_ENV` block above that line is each app's own.

## Billing (unchanged)

| | Free (`BASIC`) | Pro (`PRO`) | Network (`NETWORK`) |
|---|---|---|---|
| Platform fee per sale | 5% | 1.5% | 0% |
| Price a month | 0 | $12 / €12 / 49 PLN | $29 / €29 / 119 PLN |
| Stripe lookup keys | none | `quicksystems_pro_monthly_{usd,eur,pln}` | `quicksystems_network_monthly_{usd,eur,pln}` |

Prices, price ids and lookup keys did not change, so no billing migration is needed. Stripe's processing fee is
separate and is charged by Stripe on every plan. A per-seller `feePercentOverride` still wins over the plan fee, and an
admin grant (`grantedPlan`, `grantedPlanUntil`) gives the higher of the grant and the subscription.

## Resource limits (`planLimit(value, key)`, `null` = unlimited under fair use)

| key | Free | Pro | Network | fair-use cap (`FAIR_USE`) |
|---|---|---|---|---|
| `shops` (quickshop) | 1 | 5 | null | 100 |
| `serversPerShop` (quickshop) | 1 | 5 | null | 100 |
| `activeProductsPerShop` (quickshop) | 25 | 250 | null | 5000 |
| `discordServers` (quickpay) | 1 | 3 | null | 100 |
| `websites` (quickpay) | 1 | 5 | null | 100 |
| `activeProducts` (quickpay, whole workspace) | 25 | 250 | null | 5000 |
| `teamMembers` (seats besides the owner) | 0 | 3 | 15 | 15 |

`enforcedLimit()` is the number the server compares against (the limit, or the fair-use cap). `canAddResource(value, key,
used)` answers whether one more fits.

## Features (`planAllows(value, feature)`)

Free has none. Pro has every feature except `customCss`, `apiAccess`, `advancedRoles`, `networkManagement`,
`prioritySupport` and `webhookEndpoints`. Network has all of them.

`premiumThemes, customDomain, advancedAppearance, customCss, advancedProducts, scheduledPromotions, advancedCoupons,
advancedAnalytics, exports, branding, apiAccess, advancedRoles, networkManagement, prioritySupport, affiliates,
automations, webhookEndpoints`

## Rules both apps follow

- Limits are enforced on the server, inside a transaction that locks the seller's user row before counting, so two
  requests cannot both take the last slot (quickpay: `src/lib/plan-usage.js` `reserveSlot`).
- Limits only refuse the next resource. Nothing a seller already has is deleted, hidden, paused or stopped from selling
  when they are above a limit, after a downgrade or because they had it before limits existed. Switched off products
  never count toward `activeProducts`.
- A refusal answers HTTP 403 with `error: true`, a translated-ready `message` and `code: "plan_limit" | "plan_feature"`.
  The rest of the body differs per app, since both already have routes and tests built on it:
  - quickpay: `{ code: "plan_limit" | "plan_feature" | "fair_use_limit", upgrade: { id, key, name } | null, limit, used }`
    (`src/lib/plan-features.js`, `src/lib/plan-usage.js`).
  - quickshop: `{ code: "plan_limit" | "plan_feature", limit | feature (the key), max, current, plan, upgrade: "PRO" |
    "NETWORK" | null }`; a fair-use refusal is `plan_limit` with `upgrade: null` (`src/lib/entitlements.js`).
- quickshop locks store creation per seller with `pg_advisory_xact_lock(hashtext('quickshop:shops:<userId>'))` and per
  store resources with a per-store advisory lock; quickpay locks the seller's users row. Both also check the account is
  live (not deleted or being deleted) in the same transaction.
- Custom CSS and hidden branding in quickshop follow the live plan; other saved paid settings keep working.
- Payment correctness, refunds, disputes, security and basic delivery never depend on the plan.
- Feature settings saved on a higher plan are kept after a downgrade. Where a feature would keep acting on its own
  (extra webhook endpoints, API keys, custom team permissions), it is paused until the plan has the feature again.

## quickpay specifics

`src/lib/plan-features.js` maps the contract to quickpay: `quickpayLimits()` adds export schedules, webhook history
days, webhook endpoints per website (1, 1, 5) and API keys (0, 0, 10); `QUICKPAY_FEATURES` is the list the pricing page
and the usage page (`/dash/usage`) render, so nothing is advertised that the server does not enforce.

## Database

The `quicksystems` schema is shared. quickpay owns `prisma/migrations` and applies every migration with
`scripts/migrate.mjs`, including additive SQL quickshop needs (for example `20261222200000_quickshop_expansion`).
Migrations are additive only: new nullable or defaulted columns and new tables, nothing renamed or dropped.

## Price review

Prices were kept. The paid plans now differ in concrete capacity (servers, websites, products, seats) and in tools
(affiliates, promotions, automations, branding, API keys, webhook endpoints, custom permissions) rather than only in the
fee, which strengthens the case for the existing prices without a change that would need a Stripe price migration.
