const SCHEMA = "quicksystems";
const DAY_MS = 24 * 60 * 60 * 1000;

export const EVENT_RETENTION_MS = 30 * DAY_MS;
export const PAGE_SIZE = 100;
export const MAX_PAGES = 200;
export const PAUSE_MS = 60;

export const CONNECT_EVENTS = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "checkout.session.expired",
  "charge.refunded",
  "charge.dispute.created",
  "charge.dispute.updated",
  "charge.dispute.closed",
];

export const PLATFORM_EVENTS = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "customer.subscription.updated",
  "customer.subscription.deleted",
];

export const RESEND = "RESEND";
export const RECORDED = "SKIP (already recorded)";
export const NOT_PAID = "SKIP (not paid)";
export const NOT_OURS = "SKIP (not quickpay)";
export const PARTIAL = "SKIP (partial refund)";
export const NOTHING = "SKIP (nothing to release)";
export const REVERSED = "MANUAL (refunded or disputed)";
export const CHECK = "MANUAL (check by hand)";
export const NO_EVENT = "MANUAL (no event to resend)";

const ORDER = {
  "checkout.session.completed": 1,
  "checkout.session.async_payment_succeeded": 1,
  "charge.refunded": 2,
  "charge.dispute.created": 3,
  "charge.dispute.updated": 4,
  "charge.dispute.closed": 5,
  "checkout.session.expired": 6,
  "checkout.session.async_payment_failed": 6,
  "customer.subscription.updated": 7,
  "customer.subscription.deleted": 7,
};

const CLOSED_DISPUTE = new Set(["won", "lost", "warning_closed"]);
const ACTIVE_SUBSCRIPTION = new Set(["active", "trialing"]);
const ZERO_DECIMAL = new Set(["jpy"]);

const USAGE = "usage: node scripts/stripe-webhook-reconcile.mjs --since <date> [--until <date>]";

const idOf = (value) => (typeof value === "string" ? value : value?.id ?? null);

const paid = (status) => status === "paid" || status === "no_payment_required";

function calendarDay(text) {
  const day = Date.parse(`${text}T00:00:00Z`);
  return !Number.isNaN(day) && new Date(day).toISOString().slice(0, 10) === text ? day : null;
}

function parseDate(value, name, endOfDay) {
  if (typeof value !== "string" || !value) throw new Error(`${name} needs a date\n${USAGE}`);
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const day = calendarDay(value);
    if (day == null) throw new Error(`${name} is not a valid date: ${value}`);
    return new Date(endOfDay ? day + DAY_MS - 1000 : day);
  }
  if (!/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(value)) {
    throw new Error(`${name} must be YYYY-MM-DD or an ISO time with a zone: ${value}`);
  }
  const time = Date.parse(value);
  if (calendarDay(value.slice(0, 10)) == null || Number.isNaN(time)) throw new Error(`${name} is not a valid date: ${value}`);
  return new Date(time);
}

export function parseArgs(argv, now = new Date()) {
  const values = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const match = /^--(since|until)(?:=(.*))?$/.exec(arg);
    if (!match) throw new Error(`unknown argument: ${arg}\n${USAGE}`);
    if (match[1] in values) throw new Error(`--${match[1]} was given twice`);
    values[match[1]] = match[2] ?? argv[++i];
  }
  if (!("since" in values)) throw new Error(USAGE);
  const since = parseDate(values.since, "--since", false);
  const given = "until" in values ? parseDate(values.until, "--until", true) : now;
  const until = given > now ? now : given;
  if (since >= until) throw new Error("--since must be before --until and before now");
  return { since, until };
}

export function readEnv(env) {
  const stripeKey = env.STRIPE_SECRET_KEY;
  const databaseUrl = env.DATABASE_URL;
  if (!stripeKey) throw new Error("STRIPE_SECRET_KEY is not set in the environment");
  if (!databaseUrl) throw new Error("DATABASE_URL is not set in the environment");
  const kind = /^(sk|rk)_(live|test)_/.exec(stripeKey);
  if (!kind) throw new Error("STRIPE_SECRET_KEY is not a Stripe secret or restricted key");
  return {
    stripeKey,
    databaseUrl,
    mode: kind[2],
    restricted: kind[1] === "rk",
    applicationId: env.STRIPE_CONNECT_APPLICATION_ID || null,
  };
}

export function redact(text, secrets) {
  let out = String(text ?? "");
  for (const secret of secrets) {
    if (typeof secret === "string" && secret.length >= 8) out = out.split(secret).join("[redacted]");
  }
  return out
    .replace(/\b(sk|rk|whsec)_[A-Za-z0-9_]+/g, "[redacted]")
    .replace(/(postgres(?:ql)?:\/\/)[^@\s]+@/gi, "$1[redacted]@");
}

export function readOnlyStripe(stripe, { pause = PAUSE_MS, sleep = defaultSleep } = {}) {
  const call = async (fn) => {
    if (pause > 0) await sleep(pause);
    return fn();
  };
  const connect = (account) => (account ? [{ stripeAccount: account }] : []);
  return Object.freeze({
    listEvents: (params, account) => call(() => stripe.events.list(params, ...connect(account))),
    listSessions: (params, account) => call(() => stripe.checkout.sessions.list(params, ...connect(account))),
    listRefunds: (params, account) => call(() => stripe.refunds.list(params, ...connect(account))),
    listDisputes: (params, account) => call(() => stripe.disputes.list(params, ...connect(account))),
    paymentIntent: (id, account) =>
      call(() => stripe.paymentIntents.retrieve(id, { expand: ["latest_charge"] }, ...connect(account))),
    charge: (id, account) => call(() => stripe.charges.retrieve(id, {}, ...connect(account))),
    subscription: (id) => call(() => stripe.subscriptions.retrieve(id)),
  });
}

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function listAll(list, params, account, { maxPages = MAX_PAGES } = {}) {
  const items = [];
  let after = null;
  for (let page = 0; page < maxPages; page += 1) {
    const result = await list({ ...params, limit: PAGE_SIZE, ...(after ? { starting_after: after } : {}) }, account);
    const data = Array.isArray(result?.data) ? result.data : [];
    items.push(...data);
    if (!result?.has_more || !data.length) return { items, truncated: false };
    after = data.at(-1).id;
  }
  return { items, truncated: true };
}

export async function readOnly(client, fn) {
  await client.query("BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
  try {
    const { rows } = await client.query("SHOW transaction_read_only");
    if (rows?.[0]?.transaction_read_only !== "on") throw new Error("the database did not open a read only transaction");
    await client.query("SET LOCAL statement_timeout = '60s'");
    const select = async (sql, params = []) => {
      if (!/^\s*SELECT\s/i.test(sql) || sql.includes(";")) throw new Error("only single SELECT statements are allowed");
      const result = await client.query(sql, params);
      return result.rows;
    };
    return await fn(select);
  } finally {
    await client.query("ROLLBACK");
  }
}

export async function loadAccounts(select) {
  const rows = await select(
    `SELECT "id", "stripeAccountId", "deletedAt" FROM "${SCHEMA}"."users"
     WHERE "stripeAccountId" IS NOT NULL ORDER BY "stripeAccountId"`
  );
  return rows.map((row) => ({ userId: row.id, account: row.stripeAccountId, deleted: Boolean(row.deletedAt) }));
}

export async function loadSubscribers(select) {
  return select(
    `SELECT "id", "stripeSubscriptionId", "stripeSubscriptionStatus", "accountType", "deletedAt"
     FROM "${SCHEMA}"."users" WHERE "stripeSubscriptionId" IS NOT NULL AND "deletedAt" IS NULL ORDER BY "id"`
  );
}

export function wanted(rows) {
  const want = { paymentIntents: new Set(), disputes: new Set(), sessions: new Set(), users: new Set(), subscriptions: new Set() };
  for (const row of rows) {
    const object = row.object ?? {};
    if (row.type.startsWith("checkout.session.")) {
      want.sessions.add(object.id);
      if (idOf(object.payment_intent)) want.paymentIntents.add(idOf(object.payment_intent));
      const user = object.metadata?.userId || object.client_reference_id;
      if (user) want.users.add(user);
      if (idOf(object.subscription)) want.subscriptions.add(idOf(object.subscription));
    } else if (row.type === "charge.refunded") {
      if (idOf(object.payment_intent)) want.paymentIntents.add(idOf(object.payment_intent));
    } else if (row.type.startsWith("charge.dispute.")) {
      want.disputes.add(object.id);
      if (idOf(object.payment_intent)) want.paymentIntents.add(idOf(object.payment_intent));
    } else if (row.type.startsWith("customer.subscription.")) {
      want.subscriptions.add(object.id);
      if (object.metadata?.userId) want.users.add(object.metadata.userId);
    }
  }
  for (const key of Object.keys(want)) want[key] = [...want[key]].filter(Boolean);
  return want;
}

export async function loadFacts(select, want) {
  const sales = new Map();
  const disputes = new Map();
  const payLinks = new Map();
  const reserved = new Set();
  const usersById = new Map();
  const usersBySubscription = new Map();

  if (want.paymentIntents.length) {
    const rows = await select(
      `SELECT s."id", s."paymentIntentId", s."source", s."delivered", s."deliveryError", s."refundedAt",
              s."disputeId", s."disputeStatus", s."disputeClosedAt", s."disputeOutcome",
              u."stripeAccountId" AS "sellerAccount"
       FROM "${SCHEMA}"."sales" s LEFT JOIN "${SCHEMA}"."users" u ON u."id" = s."sellerId"
       WHERE s."paymentIntentId" = ANY($1::text[])`,
      [want.paymentIntents]
    );
    for (const row of rows) sales.set(row.paymentIntentId, row);
  }

  const saleIds = [...sales.values()].map((sale) => sale.id);
  if (want.disputes.length || saleIds.length) {
    const rows = await select(
      `SELECT "id", "saleId", "status", "outcome", "closedAt" FROM "${SCHEMA}"."sale_disputes"
       WHERE "id" = ANY($1::text[]) OR "saleId" = ANY($2::text[])`,
      [want.disputes, saleIds]
    );
    for (const row of rows) disputes.set(row.id, row);
  }

  if (want.sessions.length) {
    const rows = await select(
      `SELECT "id", "sessionId", "status", "discountCodeId", "discountReleased" FROM "${SCHEMA}"."pay_links"
       WHERE "sessionId" = ANY($1::text[])`,
      [want.sessions]
    );
    for (const row of rows) payLinks.set(row.sessionId, row);
    const holders = rows.map((row) => row.id);
    if (holders.length) {
      const codes = await select(
        `SELECT DISTINCT "reservedBy" FROM "${SCHEMA}"."product_codes"
         WHERE "reservedBy" = ANY($1::text[]) AND "saleId" IS NULL`,
        [holders]
      );
      for (const code of codes) reserved.add(code.reservedBy);
    }
  }

  if (want.users.length || want.subscriptions.length) {
    const rows = await select(
      `SELECT "id", "stripeSubscriptionId", "stripeSubscriptionStatus", "accountType", "deletedAt"
       FROM "${SCHEMA}"."users" WHERE "id" = ANY($1::text[]) OR "stripeSubscriptionId" = ANY($2::text[])`,
      [want.users, want.subscriptions]
    );
    for (const row of rows) {
      usersById.set(row.id, row);
      if (row.stripeSubscriptionId) usersBySubscription.set(row.stripeSubscriptionId, row);
    }
  }

  return { sales, disputes, payLinks, reserved, usersById, usersBySubscription };
}

export function stripeNeeds(rows, facts) {
  const intents = [];
  const charges = [];
  const subscriptions = new Set();
  const seen = new Set();
  for (const row of rows) {
    const object = row.object ?? {};
    if (!row.account && (row.type === "checkout.session.completed" || row.type === "checkout.session.async_payment_succeeded")) {
      if (object.mode === "subscription" && idOf(object.subscription)) subscriptions.add(idOf(object.subscription));
    } else if (row.type === "customer.subscription.updated" && object.id) {
      subscriptions.add(object.id);
    }
    if (!row.account) continue;
    if (row.type === "checkout.session.completed" || row.type === "checkout.session.async_payment_succeeded") {
      const pi = idOf(object.payment_intent);
      const key = `${row.account}:${pi}`;
      const ours = Boolean(object.metadata?.website_id || object.metadata?.guild_id);
      if (object.mode === "payment" && ours && paid(object.payment_status) && pi && !facts.sales.has(pi) && !seen.has(key)) {
        seen.add(key);
        intents.push({ id: pi, account: row.account });
      }
    } else if (row.type.startsWith("charge.dispute.") && !idOf(object.payment_intent)) {
      if (object.charge && typeof object.charge === "object" && idOf(object.charge.payment_intent)) continue;
      const charge = idOf(object.charge);
      const key = `${row.account}:${charge}`;
      if (charge && !seen.has(key)) {
        seen.add(key);
        charges.push({ id: charge, account: row.account });
      }
    }
  }
  return { intents, charges, subscriptions: [...subscriptions] };
}

export async function fetchStripeFacts(api, needs) {
  const intents = new Map();
  const charges = new Map();
  const subscriptions = new Map();
  const errors = [];
  for (const { id, account } of needs.intents) {
    try {
      intents.set(`${account}:${id}`, await api.paymentIntent(id, account));
    } catch (error) {
      intents.set(`${account}:${id}`, { error: errorText(error) });
      errors.push(`payment intent ${id} on ${account}: ${errorText(error)}`);
    }
  }
  for (const { id, account } of needs.charges) {
    try {
      charges.set(`${account}:${id}`, await api.charge(id, account));
    } catch (error) {
      charges.set(`${account}:${id}`, { error: errorText(error) });
      errors.push(`charge ${id} on ${account}: ${errorText(error)}`);
    }
  }
  for (const id of needs.subscriptions) {
    try {
      subscriptions.set(id, await api.subscription(id));
    } catch (error) {
      subscriptions.set(id, { error: errorText(error) });
      errors.push(`subscription ${id}: ${errorText(error)}`);
    }
  }
  return { intents, charges, subscriptions, errors };
}

const errorText = (error) => error?.code || error?.message || String(error);

const verdict = (decision, reason) => ({ decision, reason });

function saleText(sale) {
  if (!sale) return "no";
  if (sale.refundedAt) return "yes (refunded)";
  if (sale.disputeOutcome === "lost") return "yes (dispute lost)";
  if (sale.disputeId && !sale.disputeClosedAt) return "yes (disputed)";
  if (sale.delivered) return "yes (delivered)";
  return sale.deliveryError ? `yes (not delivered: ${sale.deliveryError})` : "yes (not delivered yet)";
}

function checkoutPayment(row, facts, applicationId) {
  const session = row.object ?? {};
  const meta = session.metadata ?? {};
  if (session.mode !== "payment") return verdict(NOT_OURS, `checkout mode ${session.mode ?? "unknown"}`);
  if (!meta.website_id && !meta.guild_id) return verdict(NOT_OURS, "no quickpay website or server in the metadata");
  if (!paid(session.payment_status)) return verdict(NOT_PAID, `payment_status ${session.payment_status ?? "unknown"}`);
  const pi = idOf(session.payment_intent);
  if (!pi) return verdict(NOT_PAID, "no payment intent");
  const sale = facts.sales.get(pi);
  if (sale) {
    if (sale.sellerAccount && sale.sellerAccount !== row.account) return verdict(CHECK, "the sale belongs to another connected account");
    return verdict(RECORDED, saleText(sale));
  }
  const intent = facts.intents.get(`${row.account}:${pi}`);
  if (!intent || intent.error) return verdict(CHECK, `could not read the payment intent${intent?.error ? ` (${intent.error})` : ""}`);
  const application = idOf(intent.application);
  if (applicationId && application !== applicationId) return verdict(NOT_OURS, "the payment was created by another application");
  if (intent.status !== "succeeded") return verdict(NOT_PAID, `payment intent ${intent.status}`);
  const charge = intent.latest_charge && typeof intent.latest_charge === "object" ? intent.latest_charge : null;
  if (charge?.refunded || Number(charge?.amount_refunded) > 0) return verdict(REVERSED, "paid, no sale recorded, refunded since");
  if (charge?.disputed) return verdict(REVERSED, "paid, no sale recorded, disputed since");
  return verdict(RESEND, `paid, no sale recorded${applicationId ? "" : " (application not checked)"}`);
}

function subscriptionState(user, sub) {
  if (ACTIVE_SUBSCRIPTION.has(sub.status)) {
    if (user.stripeSubscriptionId && user.stripeSubscriptionId !== sub.id) {
      return verdict(CHECK, `the user has another subscription ${user.stripeSubscriptionId}`);
    }
    if (user.stripeSubscriptionId === sub.id && user.accountType === "PRO" && user.stripeSubscriptionStatus === sub.status) {
      return verdict(RECORDED, `PRO, ${sub.status}`);
    }
    return verdict(RESEND, `subscription ${sub.status}, user is ${user.accountType} with status ${user.stripeSubscriptionStatus ?? "none"}`);
  }
  if (user.stripeSubscriptionId !== sub.id) return verdict(RECORDED, "the user moved to another subscription");
  if (user.accountType === "BASIC" && user.stripeSubscriptionStatus === sub.status) return verdict(RECORDED, `BASIC, ${sub.status}`);
  return verdict(RESEND, `subscription ${sub.status}, user is ${user.accountType} with status ${user.stripeSubscriptionStatus ?? "none"}`);
}

function checkoutSubscription(row, facts) {
  const session = row.object ?? {};
  const meta = session.metadata ?? {};
  const subId = idOf(session.subscription);
  if (meta.plan !== "pro" || !subId) return verdict(NOT_OURS, "not a quickpay Pro checkout");
  if (!paid(session.payment_status)) return verdict(NOT_PAID, `payment_status ${session.payment_status ?? "unknown"}`);
  const userId = meta.userId || session.client_reference_id;
  const user = userId ? facts.usersById.get(userId) : null;
  if (!user) return verdict(CHECK, "no user for this Pro checkout");
  if (user.deletedAt) return verdict(CHECK, "the account is deleted: a resend cancels this subscription in Stripe");
  const sub = facts.subscriptions.get(subId);
  if (!sub || sub.error) return verdict(CHECK, `could not read the subscription${sub?.error ? ` (${sub.error})` : ""}`);
  return subscriptionState(user, sub);
}

function subscriptionChange(row, facts) {
  if (row.account) return verdict(NOT_OURS, "subscription on a connected account");
  const object = row.object ?? {};
  const sub = row.type === "customer.subscription.updated" ? facts.subscriptions.get(object.id) : object;
  if (!sub || sub.error) return verdict(CHECK, `could not read the subscription${sub?.error ? ` (${sub.error})` : ""}`);
  const user = facts.usersBySubscription.get(object.id) ?? (object.metadata?.userId ? facts.usersById.get(object.metadata.userId) : null);
  if (!user) return verdict(NOT_OURS, "no user has this subscription");
  if (user.deletedAt) return verdict(CHECK, "the account is deleted: a resend cancels this subscription in Stripe");
  return subscriptionState(user, sub);
}

function refund(row, facts) {
  if (!row.account) return verdict(NOT_OURS, "refund on the platform account");
  const charge = row.object ?? {};
  const pi = idOf(charge.payment_intent);
  if (!pi) return verdict(NOT_OURS, "no payment intent");
  if (charge.refunded !== true) return verdict(PARTIAL, "partial refunds do not change the sale");
  const sale = facts.sales.get(pi);
  if (!sale && row.origin === "stripe") return verdict(NOT_OURS, "no sale for this payment: its checkout row shows it if it is a quickpay payment");
  if (!sale) return verdict(REVERSED, "no sale for this payment: decide on its checkout row first");
  if (sale.sellerAccount && sale.sellerAccount !== row.account) return verdict(CHECK, "the sale belongs to another connected account");
  if (sale.refundedAt) return verdict(RECORDED, saleText(sale));
  return verdict(RESEND, "refunded in Stripe, not in the database");
}

function disputeIntent(row, facts) {
  const dispute = row.object ?? {};
  const direct = idOf(dispute.payment_intent);
  if (direct) return direct;
  if (dispute.charge && typeof dispute.charge === "object" && idOf(dispute.charge.payment_intent)) {
    return idOf(dispute.charge.payment_intent);
  }
  const charge = facts.charges.get(`${row.account}:${idOf(dispute.charge)}`);
  return charge && !charge.error ? idOf(charge.payment_intent) : null;
}

function dispute(row, facts) {
  if (!row.account) return verdict(NOT_OURS, "dispute on the platform account");
  const object = row.object ?? {};
  const pi = disputeIntent(row, facts);
  if (!pi) return verdict(CHECK, "could not find the payment of this dispute");
  const sale = facts.sales.get(pi);
  if (!sale && row.origin === "stripe") return verdict(NOT_OURS, "no sale for this payment: its checkout row shows it if it is a quickpay payment");
  if (!sale) return verdict(REVERSED, "no sale for this payment: a checkout resend records its disputes too");
  if (sale.sellerAccount && sale.sellerAccount !== row.account) return verdict(CHECK, "the sale belongs to another connected account");
  const known =
    facts.disputes.get(object.id) ??
    (sale.disputeId === object.id ? { saleId: sale.id, status: sale.disputeStatus, closedAt: sale.disputeClosedAt } : null);
  if (known && known.saleId !== sale.id) return verdict(CHECK, "the dispute is recorded on another sale");
  const closing = row.type === "charge.dispute.closed";
  if (known?.closedAt) return verdict(RECORDED, `closed in the database (${known.outcome ?? known.status ?? "closed"})`);
  if (closing) return verdict(RESEND, known ? `closed in Stripe (${object.status}), open in the database` : "dispute not recorded");
  if (!known) return verdict(RESEND, "dispute not recorded");
  if (row.origin === "stripe" && known.status !== object.status) {
    return verdict(RESEND, `status ${object.status} in Stripe, ${known.status ?? "none"} in the database`);
  }
  return verdict(RECORDED, `open in the database (${known.status ?? "no status"})`);
}

function expired(row, facts) {
  const link = facts.payLinks.get(row.object?.id);
  if (!link) return verdict(NOTHING, "no pay link for this session");
  if (link.status === "EXPIRED") return verdict(RECORDED, "pay link EXPIRED");
  return verdict(RESEND, `pay link ${link.status}`);
}

function asyncFailed(row, facts) {
  const meta = row.object?.metadata ?? {};
  if (!row.account || !meta.guild_id) return verdict(NOT_OURS, "not a server checkout");
  const link = facts.payLinks.get(row.object?.id);
  if (!link) return verdict(NOTHING, "no pay link for this session");
  const discountHeld = Boolean(link.discountCodeId) && !link.discountReleased;
  if (!facts.reserved.has(link.id) && !discountHeld) return verdict(RECORDED, "nothing is reserved for it any more");
  return verdict(RESEND, `still reserved: ${[facts.reserved.has(link.id) ? "code" : null, discountHeld ? "discount" : null].filter(Boolean).join(", ")}`);
}

export function decide(row, facts, applicationId = null) {
  switch (row.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
      if (!row.account) {
        return row.object?.mode === "subscription"
          ? checkoutSubscription(row, facts)
          : verdict(NOT_OURS, "platform checkout that is not a Pro subscription");
      }
      return checkoutPayment(row, facts, applicationId);
    case "checkout.session.expired":
      return expired(row, facts);
    case "checkout.session.async_payment_failed":
      return asyncFailed(row, facts);
    case "charge.refunded":
      return refund(row, facts);
    case "charge.dispute.created":
    case "charge.dispute.updated":
    case "charge.dispute.closed":
      return dispute(row, facts);
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      return subscriptionChange(row, facts);
    default:
      return verdict(NOT_OURS, "event type is not handled by the webhook");
  }
}

export function objectKey(row) {
  const object = row.object ?? {};
  if (row.type === "charge.refunded") return `charge:${row.account}:${object.id}`;
  if (row.type.startsWith("charge.dispute.")) return `dispute:${row.account}:${object.id}`;
  if (row.type.startsWith("customer.subscription.")) return `subscription:${object.id}`;
  return `session:${row.account}:${object.id}`;
}

export const eventRow = (event, account) => ({
  origin: "event",
  id: event.id,
  type: event.type,
  account: account ?? null,
  created: event.created ?? 0,
  object: event.data?.object ?? {},
});

export function stripeRows({ account, sessions = [], refunds = [], disputes = [] }) {
  const rows = [];
  for (const session of sessions) {
    rows.push({ origin: "stripe", id: null, type: "checkout.session.completed", account, created: session.created ?? 0, object: session });
  }
  for (const item of refunds) {
    const charge = item.charge && typeof item.charge === "object" ? item.charge : null;
    if (!charge) continue;
    rows.push({ origin: "stripe", id: null, type: "charge.refunded", account, created: item.created ?? 0, object: charge });
  }
  for (const item of disputes) {
    const type = CLOSED_DISPUTE.has(item.status) ? "charge.dispute.closed" : "charge.dispute.updated";
    rows.push({ origin: "stripe", id: null, type, account, created: item.created ?? 0, object: item });
  }
  return rows;
}

export const subscriptionRows = (subscriptions) =>
  subscriptions
    .filter((sub) => sub && !sub.error && sub.id)
    .map((sub) => ({ origin: "stripe", id: null, type: "customer.subscription.updated", account: null, created: sub.created ?? 0, object: sub }));

function minor(amount, currency) {
  if (amount == null || !currency) return "";
  const code = String(currency).toLowerCase();
  const value = ZERO_DECIMAL.has(code) ? String(amount) : (Number(amount) / 100).toFixed(2);
  return `${value} ${code.toUpperCase()}`;
}

function rowAmount(row) {
  const object = row.object ?? {};
  if (row.type.startsWith("checkout.session.")) return minor(object.amount_total, object.currency);
  if (row.type.startsWith("charge.")) return minor(object.amount, object.currency);
  return "";
}

function rowIntent(row, facts) {
  const object = row.object ?? {};
  if (row.type.startsWith("checkout.session.") || row.type === "charge.refunded") return idOf(object.payment_intent) ?? "";
  if (row.type.startsWith("charge.dispute.")) return disputeIntent(row, facts) ?? "";
  return "";
}

const ACTIONS = {
  [RESEND]: "resend this event to its endpoint after the fix is deployed",
  [REVERSED]: "check the payment in the Stripe dashboard before any resend",
  [CHECK]: "check by hand in the Stripe dashboard and the database",
  [NO_EVENT]: "no failed event to resend: resend the latest event of this object if it is newer than 30 days, else fix it by hand",
};

export function reconcileRows({ events = [], objects = [], facts, applicationId = null }) {
  const decided = events.map((row) => ({ ...row, ...decide(row, facts, applicationId) }));
  const covered = new Set(decided.map(objectKey));
  const gaps = [];
  let checked = 0;
  for (const row of objects) {
    const key = objectKey(row);
    if (covered.has(key)) continue;
    covered.add(key);
    checked += 1;
    const result = decide(row, facts, applicationId);
    if (result.decision.startsWith("SKIP")) continue;
    gaps.push({ ...row, ...result, decision: result.decision === RESEND ? NO_EVENT : result.decision });
  }
  const sort = (a, b) => (ORDER[a.type] ?? 9) - (ORDER[b.type] ?? 9) || a.created - b.created;
  decided.sort(sort);
  gaps.sort(sort);
  return {
    events: decided.map((row) => describe(row, facts)),
    gaps: gaps.map((row) => describe(row, facts)),
    objectsChecked: checked,
  };
}

function describe(row, facts) {
  const pi = rowIntent(row, facts);
  return {
    event: row.id ?? "",
    object: row.object?.id ?? "",
    type: row.type,
    account: row.account ?? "platform",
    created: row.created ? new Date(row.created * 1000).toISOString() : "",
    paymentIntent: pi,
    amount: rowAmount(row),
    sale: pi && (row.type.startsWith("checkout.session.") || row.type.startsWith("charge.")) ? saleText(facts.sales.get(pi)) : "",
    decision: row.decision,
    reason: row.reason,
    action: ACTIONS[row.decision] ?? "",
  };
}

const cell = (value) => String(value ?? "").replace(/\|/g, "/").replace(/[\r\n]+/g, " ");

function table(headers, rows) {
  return [
    `| ${headers.map(([title]) => title).join(" | ")} |`,
    `|${headers.map(() => "---").join("|")}|`,
    ...rows.map((row) => `| ${headers.map(([, key]) => cell(row[key])).join(" | ")} |`),
  ];
}

const EVENT_COLUMNS = [
  ["evt_id", "event"],
  ["type", "type"],
  ["account", "account"],
  ["created", "created"],
  ["payment_intent", "paymentIntent"],
  ["amount", "amount"],
  ["sale", "sale"],
  ["decision", "decision"],
  ["reason", "reason"],
];

const GAP_COLUMNS = [
  ["object", "object"],
  ["state in Stripe", "type"],
  ["account", "account"],
  ["created", "created"],
  ["payment_intent", "paymentIntent"],
  ["amount", "amount"],
  ["sale", "sale"],
  ["decision", "decision"],
  ["reason", "reason"],
];

export function formatReport(report) {
  const counts = {};
  for (const row of [...report.events, ...report.gaps]) counts[row.decision] = (counts[row.decision] ?? 0) + 1;
  const lines = [
    "# Stripe webhook reconciliation (read only)",
    "",
    `- generated: ${report.generatedAt.toISOString()}`,
    `- range: ${report.since.toISOString()} to ${report.until.toISOString()}`,
    `- Stripe mode: ${report.mode}${report.restricted ? " (restricted key)" : ""}`,
    `- connected accounts checked: ${report.accounts}`,
    `- failed events listed from: ${report.eventsSince.toISOString()}`,
    `- STRIPE_CONNECT_APPLICATION_ID: ${report.applicationChecked ? "set, payments of other applications are skipped" : "not set, the application of a payment is not checked"}`,
    `- Stripe objects compared: ${report.objectsChecked}`,
    "",
  ];
  if (report.eventsSince > report.since) {
    lines.push(
      `Stripe lists events only for the last 30 days, so events from before ${report.eventsSince.toISOString()} cannot be listed or resent. Gaps from that period are in the second table.`,
      ""
    );
  }
  lines.push("## Events with failed delivery", "");
  if (report.events.length) lines.push(...table(EVENT_COLUMNS, report.events));
  else lines.push("none");
  lines.push("", "## Database gaps with no failed event", "");
  if (report.gaps.length) lines.push(...table(GAP_COLUMNS, report.gaps));
  else lines.push("none");
  lines.push("", "## Suggested action", "");
  for (const decision of [RESEND, REVERSED, CHECK, NO_EVENT]) {
    if (counts[decision]) lines.push(`- ${decision}: ${ACTIONS[decision]}`);
  }
  if (![RESEND, REVERSED, CHECK, NO_EVENT].some((decision) => counts[decision])) lines.push("- nothing to do");
  lines.push("", "## Summary", "");
  for (const [decision, count] of Object.entries(counts).sort()) lines.push(`- ${decision}: ${count}`);
  if (!Object.keys(counts).length) lines.push("- no rows");
  if (report.warnings.length) {
    lines.push("", "## Warnings", "");
    for (const warning of report.warnings) lines.push(`- ${cell(warning)}`);
  }
  lines.push("", "Nothing was written to the database or to Stripe.");
  return lines.join("\n");
}

export async function reconcile({ api, client, since, until, now = new Date(), applicationId = null, mode, restricted = false, log = () => {} }) {
  const warnings = [];
  const eventsSince = new Date(Math.max(since.getTime(), now.getTime() - EVENT_RETENTION_MS + 60 * 60 * 1000));
  const range = { gte: Math.floor(since.getTime() / 1000), lte: Math.floor(until.getTime() / 1000) };
  const eventRange = { gte: Math.floor(eventsSince.getTime() / 1000), lte: range.lte };

  const { accounts, subscribers } = await readOnly(client, async (select) => ({
    accounts: await loadAccounts(select),
    subscribers: await loadSubscribers(select),
  }));
  const distinct = [...new Set(accounts.map((row) => row.account))];

  const events = [];
  const objects = [];
  const note = (what, result) => {
    if (result.truncated) warnings.push(`${what}: stopped after ${MAX_PAGES} pages, run again with a shorter range`);
  };
  const safely = async (what, fn) => {
    try {
      return await fn();
    } catch (error) {
      warnings.push(`${what}: ${errorText(error)}`);
      return null;
    }
  };

  if (eventRange.gte < eventRange.lte) {
    log("listing failed platform events");
    const platform = await safely("platform events", () =>
      listAll(api.listEvents, { types: PLATFORM_EVENTS, delivery_success: false, created: eventRange }, null)
    );
    if (platform) {
      note("platform events", platform);
      events.push(...platform.items.map((event) => eventRow(event, null)));
    }
  }
  const platformSessions = await safely("platform checkouts", () =>
    listAll(api.listSessions, { created: range, status: "complete" }, null)
  );
  if (platformSessions) {
    note("platform checkouts", platformSessions);
    objects.push(...stripeRows({ account: null, sessions: platformSessions.items.filter((session) => session.mode === "subscription") }));
  }

  for (const account of distinct) {
    log(`reading ${account}`);
    if (eventRange.gte < eventRange.lte) {
      const listed = await safely(`events of ${account}`, () =>
        listAll(api.listEvents, { types: CONNECT_EVENTS, delivery_success: false, created: eventRange }, account)
      );
      if (listed) {
        note(`events of ${account}`, listed);
        events.push(...listed.items.map((event) => eventRow(event, account)));
      }
    }
    const sessions = await safely(`checkouts of ${account}`, () => listAll(api.listSessions, { created: range, status: "complete" }, account));
    const refunds = await safely(`refunds of ${account}`, () =>
      listAll(api.listRefunds, { created: range, expand: ["data.charge"] }, account)
    );
    const disputes = await safely(`disputes of ${account}`, () => listAll(api.listDisputes, { created: range }, account));
    for (const [what, result] of [["checkouts", sessions], ["refunds", refunds], ["disputes", disputes]]) {
      if (result) note(`${what} of ${account}`, result);
    }
    objects.push(
      ...stripeRows({
        account,
        sessions: (sessions?.items ?? []).filter((session) => session.mode === "payment"),
        refunds: (refunds?.items ?? []).filter((item) => item.status !== "failed" && item.status !== "canceled"),
        disputes: disputes?.items ?? [],
      })
    );
  }

  const subscriptionIds = subscribers.map((row) => row.stripeSubscriptionId);
  const current = new Map();
  for (const id of subscriptionIds) {
    try {
      current.set(id, await api.subscription(id));
    } catch (error) {
      warnings.push(`subscription ${id}: ${errorText(error)}`);
    }
  }
  objects.push(...subscriptionRows([...current.values()]));

  const all = [...events, ...objects];
  const facts = await readOnly(client, (select) => loadFacts(select, wanted(all)));
  const needs = stripeNeeds(all, facts);
  needs.subscriptions = needs.subscriptions.filter((id) => !current.has(id));
  const fetched = await fetchStripeFacts(api, needs);
  warnings.push(...fetched.errors);
  for (const [id, sub] of current) fetched.subscriptions.set(id, sub);

  const result = reconcileRows({
    events,
    objects,
    facts: { ...facts, intents: fetched.intents, charges: fetched.charges, subscriptions: fetched.subscriptions },
    applicationId,
  });

  return {
    ...result,
    generatedAt: now,
    since,
    until,
    eventsSince,
    mode,
    restricted,
    accounts: distinct.length,
    applicationChecked: Boolean(applicationId),
    warnings,
  };
}
