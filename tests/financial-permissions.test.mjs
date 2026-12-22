import assert from "node:assert/strict";
import { test } from "node:test";
import { loadModule, workspaceFromSession } from "./helpers.mjs";
import { acceptedLegalModule } from "./legal-helpers.mjs";

const GUILD = "1204961723006722129";
const OTHER_GUILD = "1204961723006722130";

function matches(row, where) {
  return Object.entries(where).every(([key, value]) => {
    if (key === "OR") return value.some((branch) => matches(row, branch));
    if (key === "AND") return value.every((branch) => matches(row, branch));
    const current = row[key] ?? null;
    if (value && typeof value === "object" && !(value instanceof Date)) {
      if ("not" in value) return value.not === null ? current !== null : current !== null && current !== value.not;
      if ("in" in value) return current !== null && value.in.includes(current);
    }
    if (value instanceof Date || current instanceof Date) {
      return value !== null && current !== null && new Date(current).getTime() === new Date(value).getTime();
    }
    return current === (value ?? null);
  });
}

async function world({ ownerId = null, pendingOwnerId = null, pendingOwnerAt = null } = {}) {
  const state = {
    session: null,
    productUsesCodes: false,
    claimed: [],
    refunds: [],
    connects: [],
    loginLinks: [],
    notified: [],
    beforeOwnerWrite: null,
    expiredFor: [],
    limits: [],
    limitCounts: new Map(),
  };
  const users = new Map([
    ["user_discord_owner", { id: "user_discord_owner", stripeAccountId: "acct_owner", discordId: "100000000000000001" }],
    ["user_manager", { id: "user_manager", stripeAccountId: "acct_manager", discordId: "100000000000000002" }],
    ["user_payee", { id: "user_payee", stripeAccountId: "acct_payee", discordId: "100000000000000003" }],
    ["user_outsider", { id: "user_outsider", stripeAccountId: "acct_outsider", discordId: "100000000000000004" }],
    ["user_nostripe", { id: "user_nostripe", stripeAccountId: null, discordId: "100000000000000005" }],
  ]);
  const charges = new Map([
    ["acct_owner", true],
    ["acct_manager", true],
    ["acct_payee", true],
    ["acct_outsider", true],
  ]);
  const membership = {
    user_discord_owner: [{ id: GUILD, name: "quickpay", owner: true }],
    user_manager: [{ id: GUILD, name: "quickpay", owner: false }],
    user_payee: [{ id: GUILD, name: "quickpay", owner: false }],
    user_nostripe: [{ id: GUILD, name: "quickpay", owner: true }],
    user_outsider: [{ id: OTHER_GUILD, name: "other", owner: true }],
  };
  const guilds = new Map([
    [GUILD, { id: GUILD, name: "quickpay", botAdded: true, ownerId, pendingOwnerId, pendingOwnerAt, previousOwnerId: null, ownerChangedAt: null, notifyOnSale: true, webhookUrl: null, notifications: null, roles: null, botRolePosition: null }],
    [OTHER_GUILD, { id: OTHER_GUILD, botAdded: true, ownerId: "user_outsider", pendingOwnerId: null, pendingOwnerAt: null }],
  ]);
  const sales = new Map([
    ["sale_payee", { id: "sale_payee", sellerId: "user_payee", source: "GUILD", guildId: GUILD, amount: 25, paymentIntentId: "pi_payee", refundedAt: null, delivered: false, discordUserId: "200000000000000001", deliveryCode: null, deliveryMessage: "Thanks", productId: null, grantRoleId: null, roleExpiresAt: null, roleRemovedAt: null }],
    ["sale_other", { id: "sale_other", sellerId: "user_outsider", source: "GUILD", guildId: OTHER_GUILD, amount: 25, paymentIntentId: "pi_other", refundedAt: null, delivered: false, discordUserId: "200000000000000002", deliveryCode: null, deliveryMessage: "Thanks", productId: null, grantRoleId: null, roleExpiresAt: null, roleRemovedAt: null }],
  ]);
  const products = [];
  const events = [];
  const notices = [];

  const prisma = {
    $transaction: async (work) => {
      const before = [events.length, notices.length];
      try {
        return await work(prisma);
      } catch (error) {
        events.length = before[0];
        notices.length = before[1];
        throw error;
      }
    },
    guildPayoutEvent: {
      create: async ({ data }) => {
        const row = { id: `gpev_${events.length + 1}`, createdAt: new Date(Date.now() + events.length), ...data };
        events.push(row);
        return row;
      },
      findMany: async ({ where, take }) =>
        events
          .filter((event) => event.guildId === where.guildId)
          .sort((a, b) => b.createdAt - a.createdAt)
          .slice(0, take)
          .map((event) => ({ ...event })),
    },
    userNotice: {
      findFirst: async ({ where }) => {
        const row = notices.find((notice) => notice.discordUserId === where.discordUserId && notice.kind === where.kind
          && notice.title === where.title && notice.body === where.body && !notice.sentAt && notice.attempts < where.attempts.lt);
        return row ? { id: row.id } : null;
      },
      create: async ({ data }) => {
        const row = { id: `ntc_${notices.length + 1}`, createdAt: new Date(), sentAt: null, attempts: 0, nextAttemptAt: null, ...data };
        notices.push(row);
        return row;
      },
    },
    guild: {
      findUnique: async ({ where }) => (guilds.has(where.id) ? { ...guilds.get(where.id) } : null),
      count: async ({ where }) => [...guilds.values()].filter((row) => row.ownerId === where.ownerId).length,
      updateMany: async ({ where, data }) => {
        if (state.beforeAnyWrite) {
          const hook = state.beforeAnyWrite;
          state.beforeAnyWrite = null;
          hook(guilds);
        }
        if ("ownerId" in data && state.beforeOwnerWrite) {
          const hook = state.beforeOwnerWrite;
          state.beforeOwnerWrite = null;
          hook(guilds);
        }
        const row = guilds.get(where.id);
        if (!row || !matches(row, where)) return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      },
      update: async ({ where, data }) => {
        const row = guilds.get(where.id);
        Object.assign(row, data);
        return { ...row };
      },
      upsert: async ({ where, create, update }) => {
        if (guilds.has(where.id)) Object.assign(guilds.get(where.id), update);
        else guilds.set(where.id, { ownerId: null, ...create });
        return guilds.get(where.id);
      },
    },
    user: {
      findUnique: async ({ where }) => (users.has(where.id) ? { ...users.get(where.id) } : null),
      updateMany: async ({ where, data }) => {
        const row = users.get(where.id);
        if (!row || !matches(row, where)) return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      },
      findMany: async ({ where }) =>
        where.id.in.filter((id) => users.has(id)).map((id) => ({ id, name: `${id} name` })),
    },
    account: {
      findFirst: async ({ where }) => {
        if (where.provider !== "discord") return null;
        const user = [...users.values()].find((u) => u.discordId === where.providerAccountId);
        return user ? { userId: user.id } : null;
      },
      findMany: async ({ where }) => {
        if (where.provider !== "discord") return [];
        return where.userId.in
          .filter((id) => users.get(id)?.discordId)
          .map((id) => ({ userId: id, providerAccountId: users.get(id).discordId }));
      },
    },
    sale: {
      findFirst: async ({ where }) => {
        const row = [...sales.values()].find((sale) => matches(sale, where));
        return row ? { ...row } : null;
      },
      update: async ({ where, data }) => Object.assign(sales.get(where.id), data),
      updateMany: async ({ where, data }) => {
        const row = sales.get(where.id);
        if (!row || !matches(row, where)) return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      },
    },
    guildProduct: {
      create: async ({ data }) => {
        const product = { id: `product_${products.length + 1}`, createdAt: new Date(), ...data };
        products.push(product);
        return product;
      },
      findUnique: async () => (state.productUsesCodes ? { useCodes: true } : null),
    },
  };

  const api = {
    ok: (data, init) => Response.json({ error: false, ...data }, init),
    fail: (message, status = 400) => Response.json({ error: true, message }, { status }),
  };
  const session = { getSession: async () => (state.session ? { user: { id: state.session } } : null) };
  const discord = {
    getManageableGuilds: async (userId) => ({ guilds: membership[userId] ?? [], reauthorise: false }),
  };
  const stripeConnect = {
    getAccountStatus: async (account) => ({ chargesEnabled: charges.get(account) === true }),
    getOrCreateAccount: async (user) => {
      state.connects.push(user.id);
      return users.get(user.id).stripeAccountId ?? `acct_new_${user.id}`;
    },
  };
  const stripe = {
    isStripeConfigured: () => true,
    getBaseUrl: () => "https://quickpay.test",
    getStripe: () => ({
      refunds: { create: async (params, options) => state.refunds.push({ params, options }) },
      paymentIntents: { retrieve: async (id) => ({ id, latest_charge: { id: `ch_${id}`, application_fee: "fee_1", application_fee_amount: 50 } }) },
      accountLinks: { create: async ({ account }) => ({ url: `https://connect.stripe.com/setup/${account}` }) },
      accounts: {
        retrieve: async () => ({ controller: { stripe_dashboard: { type: "express" } } }),
        createLoginLink: async (account) => {
          state.loginLinks.push(account);
          return { url: `https://connect.stripe.com/express/${account}` };
        },
      },
    }),
  };

  const guildsLib = await loadModule("src/lib/guilds.js", {
    "@/lib/prisma": { prisma },
    "@/lib/discord": discord,
    "@/lib/stripe-connect": stripeConnect,
    "@/lib/stripe": stripe,
  });
  const notify = { notifyGuild: async (...args) => state.notified.push(args) };
  const noticesLib = await loadModule("src/lib/notices.js", { "@/lib/prisma": { prisma } });
  const payoutEvents = await loadModule("src/lib/payout-events.js", {
    "@/lib/prisma": { prisma },
    "@/lib/notices": noticesLib,
  });
  const deliveries = await loadModule("src/lib/deliveries.js", {
    "@/lib/prisma": { prisma },
    "@/lib/product-codes": { OUT_OF_CODES: "OUT_OF_CODES", CODE_PENDING: "CODE_PENDING", LIMIT_EXCEEDED: "LIMIT_EXCEEDED" },
  });

  const routes = {
    payouts: await loadModule("src/app/api/guilds/[id]/payouts/route.js", {
      "@/lib/handover-subscriptions": { subscriptionsStaying: async () => [], subscriptionsStayMessage: () => "" },
      "@/lib/legal": await acceptedLegalModule(),
      "@/lib/session": session,
      "@/lib/workspace": workspaceFromSession(session),
      "@/lib/prisma": { prisma },
      "@/lib/api": api,
      "@/lib/guilds": guildsLib,
      "@/lib/notify": notify,
      "@/lib/pay-link": {
        expireSellerCheckouts: async (args) => {
          state.expiredFor.push(args);
          return 0;
        },
      },
      "@/lib/notices": noticesLib,
      "@/lib/payout-events": payoutEvents,
      "@/lib/rate-limit": {
        rateLimit: async (key, options) => {
          state.limits.push([key, options]);
          const used = (state.limitCounts.get(key) ?? 0) + 1;
          state.limitCounts.set(key, used);
          return { ok: used <= options.limit };
        },
      },
    }),
    refund: await loadModule("src/app/api/sales/[id]/refund/route.js", {
      "@/lib/prisma": { prisma },
      "@/lib/session": session,
      "@/lib/workspace": workspaceFromSession(session),
      "@/lib/api": api,
      "@/lib/stripe": stripe,
      "@/lib/refunds": await import("../src/lib/refunds.js"),
    }),
    settings: await loadModule("src/app/api/guilds/[id]/route.js", {
      "@/lib/session": session,
      "@/lib/workspace": workspaceFromSession(session),
      "@/lib/prisma": { prisma },
      "@/lib/api": api,
      "@/lib/guilds": guildsLib,
    }),
    products: await loadModule("src/app/api/guilds/[id]/products/route.js", {
      "@/lib/session": session,
      "@/lib/workspace": workspaceFromSession(session),
      "@/lib/prisma": { prisma },
      "@/lib/api": api,
      "@/lib/guilds": guildsLib,
      "@/lib/product-input": {
        parseProductInput: (body) => ({ data: { name: body.name, price: body.price, currency: "PLN", deliveryMessage: "Thanks" } }),
        PRODUCT_SELECT: {},
        serialiseProduct: (product) => ({ ...product, createdAt: product.createdAt.toISOString() }),
      },
    }),
    redeliver: await loadModule("src/app/api/sales/[id]/redeliver/route.js", {
      "@/lib/session": session,
      "@/lib/workspace": workspaceFromSession(session),
      "@/lib/prisma": { prisma },
      "@/lib/api": api,
      "@/lib/product-codes": {
        claimCodeForSale: async (args) => (state.productUsesCodes ? (state.claimed.push(args), "CODE-NEW") : null),
        OUT_OF_CODES: "OUT_OF_CODES",
      },
      "@/lib/deliveries": {
        roleHasEnded: () => false,
        disputeLost: deliveries.disputeLost,
        disputeOpen: deliveries.disputeOpen,
        notDisputedWhere: deliveries.notDisputedWhere,
      },
      "@/lib/guilds": guildsLib,
      "@/lib/rate-limit": {
        rateLimit: async (key, options) => {
          state.limits.push([key, options]);
          const used = (state.limitCounts.get(key) ?? 0) + 1;
          state.limitCounts.set(key, used);
          return { ok: used <= options.limit };
        },
      },
    }),
    connect: await loadModule("src/app/api/stripe/connect/route.js", {
      "@/lib/legal": await acceptedLegalModule(),
      "@/lib/session": session,
      "@/lib/workspace": workspaceFromSession(session),
      "@/lib/prisma": { prisma },
      "@/lib/api": api,
      "@/lib/stripe": stripe,
      "@/lib/stripe-connect": stripeConnect,
    }),
    dashboard: await loadModule("src/app/api/stripe/dashboard/route.js", {
      "@/lib/session": session,
      "@/lib/workspace": workspaceFromSession(session),
      "@/lib/prisma": { prisma },
      "@/lib/api": api,
      "@/lib/stripe": stripe,
    }),
  };

  const call = async (route, as, { id = GUILD, body, method = "POST" } = {}) => {
    state.session = as;
    const request = new Request("https://quickpay.test/api", {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const response = await route[method](request, { params: Promise.resolve({ id }) });
    return { status: response.status, body: await response.json() };
  };

  return { state, guilds, sales, products, users, charges, routes, call, guildsLib, events, notices, membership, guild: () => guilds.get(GUILD) };
}

test("manager can edit ordinary server settings", async () => {
  const w = await world({ ownerId: "user_payee" });
  const res = await w.call(w.routes.settings, "user_manager", {
    method: "PATCH",
    body: { notifyOnSale: false, notifications: { paymentSuccess: true } },
  });
  assert.equal(res.status, 200);
  assert.equal(w.guild().notifyOnSale, false);
  assert.equal(w.guild().notifications.paymentSuccess, true);
  assert.equal(w.guild().ownerId, "user_payee");
});

test("manager can create products and it never claims an unowned server", async () => {
  const w = await world({ ownerId: null });
  const res = await w.call(w.routes.products, "user_manager", { body: { name: "VIP", price: 10 } });
  assert.equal(res.status, 201);
  assert.equal(w.products.length, 1);
  assert.equal(w.guild().ownerId, null);
});

test("manager cannot claim an unowned server's payouts", async () => {
  const w = await world({ ownerId: null });
  const res = await w.call(w.routes.payouts, "user_manager", { body: { action: "claim", confirm: true } });
  assert.equal(res.status, 403);
  assert.equal(w.guild().ownerId, null);
});

test("manager cannot change the payout recipient or take over financial ownership", async () => {
  const w = await world({ ownerId: "user_payee" });
  for (const body of [{}, { action: "claim" }, { action: "claim", confirm: true }]) {
    const res = await w.call(w.routes.payouts, "user_manager", { body });
    assert.equal(res.status, 403, JSON.stringify(body));
  }
  assert.equal(w.guild().ownerId, "user_payee");
  assert.equal(w.guild().previousOwnerId, null);
});

test("manager cannot hand payouts to anyone, including themselves", async () => {
  const w = await world({ ownerId: "user_payee" });
  const offer = await w.call(w.routes.payouts, "user_manager", {
    body: { action: "offer", discordUserId: "100000000000000002" },
  });
  assert.equal(offer.status, 403);
  assert.equal(w.guild().pendingOwnerId, null);

  const accept = await w.call(w.routes.payouts, "user_manager", { body: { action: "accept" } });
  assert.equal(accept.status, 403);
  assert.equal(w.guild().ownerId, "user_payee");
});

test("manager cannot cancel the financial owner's handover", async () => {
  const w = await world({ ownerId: "user_payee", pendingOwnerId: "user_outsider", pendingOwnerAt: new Date() });
  const res = await w.call(w.routes.payouts, "user_manager", { body: { action: "cancel" } });
  assert.equal(res.status, 403);
  assert.equal(w.guild().pendingOwnerId, "user_outsider");
});

test("unknown payout actions are rejected", async () => {
  const w = await world({ ownerId: "user_payee" });
  for (const action of ["toString", "__proto__", "constructor", "transfer"]) {
    const res = await w.call(w.routes.payouts, "user_payee", { body: { action } });
    assert.equal(res.status, 400, action);
  }
});

test("manager cannot issue refunds", async () => {
  const w = await world({ ownerId: "user_payee" });
  const res = await w.call(w.routes.refund, "user_manager", { id: "sale_payee" });
  assert.equal(res.status, 404);
  assert.equal(w.state.refunds.length, 0);
});

test("Discord server owner who did not receive the sale cannot refund it", async () => {
  const w = await world({ ownerId: "user_payee" });
  const res = await w.call(w.routes.refund, "user_discord_owner", { id: "sale_payee" });
  assert.equal(res.status, 404);
  assert.equal(w.state.refunds.length, 0);
});

test("financial owner can refund their own sale on their own connected account", async () => {
  const w = await world({ ownerId: "user_payee" });
  const res = await w.call(w.routes.refund, "user_payee", { id: "sale_payee" });
  assert.equal(res.status, 200);
  assert.equal(w.state.refunds.length, 1);
  assert.equal(w.state.refunds[0].params.payment_intent, "pi_payee");
  assert.equal(w.state.refunds[0].options.stripeAccount, "acct_payee");
  assert.equal(w.state.refunds[0].options.idempotencyKey, "sale-refund-sale_payee");
});

test("refund of another seller's sale by id is refused (IDOR)", async () => {
  const w = await world({ ownerId: "user_payee" });
  const res = await w.call(w.routes.refund, "user_payee", { id: "sale_other" });
  assert.equal(res.status, 404);
  assert.equal(w.state.refunds.length, 0);
});

test("manager connecting Stripe only touches their own account and never the server", async () => {
  const w = await world({ ownerId: "user_payee" });
  const res = await w.call(w.routes.connect, "user_manager");
  assert.equal(res.status, 200);
  assert.deepEqual(w.state.connects, ["user_manager"]);
  assert.equal(w.guild().ownerId, "user_payee");
  assert.match(res.body.url, /acct_manager$/);
});

test("manager cannot open the payee's Stripe dashboard or payouts", async () => {
  const w = await world({ ownerId: "user_payee" });
  const res = await w.call(w.routes.dashboard, "user_manager");
  assert.equal(res.status, 200);
  assert.deepEqual(w.state.loginLinks, ["acct_manager"]);
});

test("financial owner gets a login link to their own Stripe payouts", async () => {
  const w = await world({ ownerId: "user_payee" });
  await w.call(w.routes.dashboard, "user_payee");
  assert.deepEqual(w.state.loginLinks, ["acct_payee"]);
});

test("Discord server owner can explicitly claim an unowned server", async () => {
  const w = await world({ ownerId: null });
  const res = await w.call(w.routes.payouts, "user_discord_owner", { body: { action: "claim" } });
  assert.equal(res.status, 200);
  assert.equal(w.guild().ownerId, "user_discord_owner");
});

test("a claim, handover offer or accept never makes an account that is being deleted the payee", async () => {
  const claiming = await world({ ownerId: null });
  claiming.users.get("user_discord_owner").deletionRequestedAt = new Date();
  const claim = await claiming.call(claiming.routes.payouts, "user_discord_owner", { body: { action: "claim" } });
  assert.equal(claim.status, 409);
  assert.match(claim.body.message, /being deleted/);
  assert.equal(claiming.guild().ownerId, null);
  assert.equal(claiming.events.length, 0);

  const offering = await world({ ownerId: "user_discord_owner" });
  offering.users.get("user_payee").deletedAt = new Date();
  const offer = await offering.call(offering.routes.payouts, "user_discord_owner", { body: { action: "offer", discordUserId: "100000000000000003" } });
  assert.equal(offer.status, 409);
  assert.equal(offering.guild().pendingOwnerId, null);

  const accepting = await world({ ownerId: "user_discord_owner", pendingOwnerId: "user_payee", pendingOwnerAt: new Date() });
  accepting.users.get("user_payee").deletionRequestedAt = new Date();
  const accept = await accepting.call(accepting.routes.payouts, "user_payee", { body: { action: "accept" } });
  assert.equal(accept.status, 409);
  assert.equal(accepting.guild().ownerId, "user_discord_owner");
});

test("bot checkout refuses a server whose payee account was deleted", async () => {
  const guilds = await loadModule("src/lib/guilds.js", {
    "@/lib/prisma": { prisma: {} },
    "@/lib/discord": { getManageableGuilds: async () => ({ guilds: [] }) },
    "@/lib/stripe-connect": { getAccountStatus: async () => ({ chargesEnabled: true }) },
    "@/lib/stripe": { isStripeConfigured: () => true },
  });
  assert.equal(await guilds.guildSellerState({ stripeAccountId: "acct_1", deletedAt: new Date() }), "no_owner");
  assert.equal(await guilds.guildSellerState({ stripeAccountId: "acct_1", deletionRequestedAt: new Date() }), "no_owner");
  assert.equal(await guilds.guildSellerState({ stripeAccountId: "acct_1", deletedAt: null, deletionRequestedAt: null }), "ready");
});

test("Discord server owner without finished Stripe cannot claim", async () => {
  const w = await world({ ownerId: null });
  const res = await w.call(w.routes.payouts, "user_nostripe", { body: { action: "claim" } });
  assert.equal(res.status, 409);
  assert.equal(w.guild().ownerId, null);
});

test("Discord server owner must confirm before moving payouts away from another account", async () => {
  const w = await world({ ownerId: "user_payee" });
  const first = await w.call(w.routes.payouts, "user_discord_owner", { body: { action: "claim" } });
  assert.equal(first.status, 409);
  assert.equal(w.guild().ownerId, "user_payee");
  const second = await w.call(w.routes.payouts, "user_discord_owner", { body: { action: "claim", confirm: true } });
  assert.equal(second.status, 200);
  assert.equal(w.guild().ownerId, "user_discord_owner");
  assert.equal(w.guild().previousOwnerId, "user_payee");
  assert.equal(w.state.notified.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(w.state.expiredFor)), [{ guildId: GUILD, sellerId: "user_payee" }]);
});

test("outsider cannot touch another server's payouts by swapping the guild id", async () => {
  const w = await world({ ownerId: null });
  const res = await w.call(w.routes.payouts, "user_outsider", { body: { action: "claim", confirm: true } });
  assert.equal(res.status, 404);
  assert.equal(w.guild().ownerId, null);
});

test("claim loses cleanly when ownership changes between the check and the write", async () => {
  const w = await world({ ownerId: null });
  w.state.beforeOwnerWrite = (guilds) => {
    guilds.get(GUILD).ownerId = "user_payee";
  };
  const res = await w.call(w.routes.payouts, "user_discord_owner", { body: { action: "claim" } });
  assert.equal(res.status, 409);
  assert.equal(w.guild().ownerId, "user_payee");
});

test("concurrent claims by the Discord owner produce a single owner", async () => {
  const w = await world({ ownerId: null });
  const results = await Promise.all([
    w.call(w.routes.payouts, "user_discord_owner", { body: { action: "claim" } }),
    w.call(w.routes.payouts, "user_discord_owner", { body: { action: "claim" } }),
  ]);
  assert.ok(results.every((r) => r.status === 200 || r.status === 409));
  assert.equal(w.guild().ownerId, "user_discord_owner");
});

test("financial owner can hand payouts over and only the named person can accept", async () => {
  const w = await world({ ownerId: "user_payee" });
  const offer = await w.call(w.routes.payouts, "user_payee", {
    body: { action: "offer", discordUserId: "100000000000000002" },
  });
  assert.equal(offer.status, 200);
  assert.equal(w.guild().pendingOwnerId, "user_manager");
  assert.equal(w.guild().ownerId, "user_payee");

  const wrong = await w.call(w.routes.payouts, "user_discord_owner", { body: { action: "accept" } });
  assert.equal(wrong.status, 403);

  const accepted = await w.call(w.routes.payouts, "user_manager", { body: { action: "accept" } });
  assert.equal(accepted.status, 200);
  assert.equal(w.guild().ownerId, "user_manager");
  assert.equal(w.guild().previousOwnerId, "user_payee");
  assert.equal(w.guild().pendingOwnerId, null);

  const replay = await w.call(w.routes.payouts, "user_manager", { body: { action: "accept" } });
  assert.equal(replay.status, 200);
  assert.equal(w.guild().previousOwnerId, "user_payee");
});

test("accept fails once the owner cancels, and after the offer expires", async () => {
  const w = await world({ ownerId: "user_payee" });
  await w.call(w.routes.payouts, "user_payee", { body: { action: "offer", discordUserId: "100000000000000002" } });
  const cancelled = await w.call(w.routes.payouts, "user_payee", { body: { action: "cancel" } });
  assert.equal(cancelled.status, 200);
  const late = await w.call(w.routes.payouts, "user_manager", { body: { action: "accept" } });
  assert.equal(late.status, 403);
  assert.equal(w.guild().ownerId, "user_payee");

  const stale = await world({
    ownerId: "user_payee",
    pendingOwnerId: "user_manager",
    pendingOwnerAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
  });
  const expired = await stale.call(stale.routes.payouts, "user_manager", { body: { action: "accept" } });
  assert.equal(expired.status, 403);
  assert.equal(stale.guild().ownerId, "user_payee");
});

test("accept loses if the owner re-issues the offer meanwhile", async () => {
  const w = await world({ ownerId: "user_payee", pendingOwnerId: "user_manager", pendingOwnerAt: new Date() });
  w.state.beforeOwnerWrite = (guilds) => {
    guilds.get(GUILD).pendingOwnerAt = new Date(Date.now() + 1000);
  };
  const res = await w.call(w.routes.payouts, "user_manager", { body: { action: "accept" } });
  assert.equal(res.status, 409);
  assert.equal(w.guild().ownerId, "user_payee");
});

test("accepting requires the new payee to have finished Stripe", async () => {
  const w = await world({ ownerId: "user_payee", pendingOwnerId: "user_manager", pendingOwnerAt: new Date() });
  w.charges.set("acct_manager", false);
  const res = await w.call(w.routes.payouts, "user_manager", { body: { action: "accept" } });
  assert.equal(res.status, 409);
  assert.equal(w.guild().ownerId, "user_payee");
});

test("manager can retry delivery for an order in their server", async () => {
  const w = await world({ ownerId: "user_payee" });
  const res = await w.call(w.routes.redeliver, "user_manager", { id: "sale_payee" });
  assert.equal(res.status, 200);
  assert.equal(w.sales.get("sale_payee").delivered, false);
});

test("a former payee can resend what an order holds but cannot take a new code from the current payee's stock", async () => {
  const w = await world({ ownerId: "user_manager" });
  w.state.productUsesCodes = true;
  w.membership.user_payee = [];
  const sale = w.sales.get("sale_payee");
  Object.assign(sale, { productId: "product_codes", delivered: true, deliveryMessage: null });

  const refused = await w.call(w.routes.redeliver, "user_payee", { id: "sale_payee" });
  assert.equal(refused.status, 403);
  assert.match(refused.body.message, /payments now go to another account/);
  assert.deepEqual(w.state.claimed, [], "no code leaves the new payee's stock");
  assert.equal(sale.deliveryCode, null);

  sale.deliveryCode = "CODE-OLD";
  const resend = await w.call(w.routes.redeliver, "user_payee", { id: "sale_payee" });
  assert.equal(resend.status, 200, "the code the order already holds can be sent again");
  assert.deepEqual(w.state.claimed, []);

  sale.deliveryCode = null;
  sale.delivered = true;
  w.membership.user_payee = [{ id: GUILD, name: "quickpay", owner: false }];
  const asManager = await w.call(w.routes.redeliver, "user_payee", { id: "sale_payee" });
  assert.equal(asManager.status, 200, "someone who still manages the server keeps a manager's authority");
  assert.equal(w.state.claimed.length, 1);

  sale.deliveryCode = null;
  sale.delivered = true;
  w.membership.user_payee = [];
  w.guild().ownerId = "user_payee";
  w.state.limitCounts.clear();
  const current = await w.call(w.routes.redeliver, "user_payee", { id: "sale_payee" });
  assert.equal(current.status, 200, "the current payee takes a code from their own stock");
  assert.equal(w.state.claimed.length, 2);
  assert.equal(sale.deliveryCode, "CODE-NEW");

  sale.deliveryCode = null;
  sale.delivered = true;
  w.guild().ownerId = null;
  w.state.limitCounts.clear();
  const unclaimed = await w.call(w.routes.redeliver, "user_payee", { id: "sale_payee" });
  assert.equal(unclaimed.status, 403);
  assert.match(unclaimed.body.message, /no payout account right now/, "a server nobody is paid for is not described as paying someone else");
  assert.equal(w.state.claimed.length, 2);
});

test("redelivery of an order from a server you do not manage is refused (IDOR)", async () => {
  const w = await world({ ownerId: "user_payee" });
  const res = await w.call(w.routes.redeliver, "user_manager", { id: "sale_other" });
  assert.equal(res.status, 404);
});

test("anonymous requests to financial endpoints are refused", async () => {
  const w = await world({ ownerId: "user_payee" });
  for (const [route, id] of [[w.routes.payouts, GUILD], [w.routes.refund, "sale_payee"], [w.routes.connect, GUILD], [w.routes.dashboard, GUILD]]) {
    const res = await w.call(route, null, { id, body: { action: "claim", confirm: true } });
    assert.equal(res.status, 401);
  }
  assert.equal(w.state.refunds.length, 0);
  assert.equal(w.guild().ownerId, "user_payee");
});

test("payout permissions keep Discord management and money apart", async () => {
  const w = await world();
  const { payoutPermissions } = w.guildsLib;
  const guild = { ownerId: "user_payee", pendingOwnerId: null, pendingOwnerAt: null };
  assert.deepEqual(JSON.parse(JSON.stringify(payoutPermissions({ ...guild, isDiscordOwner: false }, "user_manager"))), {
    isFinancialOwner: false,
    isDiscordOwner: false,
    canClaim: false,
    canTransfer: false,
    canAccept: false,
    canRefund: false,
  });
  const payee = payoutPermissions({ ...guild, isDiscordOwner: false }, "user_payee");
  assert.equal(payee.canRefund, true);
  assert.equal(payee.canTransfer, true);
  const discordOwner = payoutPermissions({ ...guild, isDiscordOwner: true }, "user_discord_owner");
  assert.equal(discordOwner.canRefund, false);
  assert.equal(discordOwner.canTransfer, false);
  assert.equal(discordOwner.canClaim, true);
});

test("a handover cannot be accepted once the server has no financial owner", async () => {
  const w = await world({ ownerId: null, pendingOwnerId: "user_manager", pendingOwnerAt: new Date() });
  const res = await w.call(w.routes.payouts, "user_manager", { body: { action: "accept" } });
  assert.equal(res.status, 403);
  assert.equal(w.guild().ownerId, null);
});

test("cancel reports a conflict when payouts already moved", async () => {
  const w = await world({ ownerId: "user_payee", pendingOwnerId: "user_manager", pendingOwnerAt: new Date() });
  w.state.beforeAnyWrite = (guilds) => {
    Object.assign(guilds.get(GUILD), { ownerId: "user_manager", pendingOwnerId: null, pendingOwnerAt: null });
  };
  const res = await w.call(w.routes.payouts, "user_payee", { body: { action: "cancel" } });
  assert.equal(res.status, 409);
  assert.equal(w.guild().ownerId, "user_manager");
});

test("redelivery is refused after a lost dispute and held while a dispute is open", async () => {
  const w = await world({ ownerId: "user_payee" });
  const sale = w.sales.get("sale_payee");
  Object.assign(sale, { delivered: true, disputeId: "dp_1", disputeClosedAt: null, disputeOutcome: null });
  let res = await w.call(w.routes.redeliver, "user_payee", { id: "sale_payee" });
  assert.equal(res.status, 409);
  assert.match(res.body.message, /disputed/);
  Object.assign(sale, { disputeClosedAt: new Date(), disputeOutcome: "lost" });
  res = await w.call(w.routes.redeliver, "user_payee", { id: "sale_payee" });
  assert.equal(res.status, 409);
  assert.match(res.body.message, /won a dispute/);
  assert.equal(sale.delivered, true);
  Object.assign(sale, { disputeOutcome: "won" });
  res = await w.call(w.routes.redeliver, "user_payee", { id: "sale_payee" });
  assert.equal(res.status, 200);
  assert.equal(sale.delivered, false);
});

test("a dispute that closes lost between the check and the write still blocks redelivery", async () => {
  const w = await world({ ownerId: "user_payee" });
  const sale = w.sales.get("sale_payee");
  sale.delivered = true;
  const limits = w.state.limits;
  const realPush = limits.push.bind(limits);
  limits.push = (...args) => {
    Object.assign(sale, { disputeId: "dp_1", disputeClosedAt: new Date(), disputeOutcome: "lost" });
    return realPush(...args);
  };
  const res = await w.call(w.routes.redeliver, "user_payee", { id: "sale_payee" });
  assert.equal(res.status, 409);
  assert.equal(sale.delivered, true);
});

test("redelivery is throttled per user, per server and per order and queues behind fresh orders", async () => {
  const w = await world({ ownerId: "user_payee" });
  const sale = w.sales.get("sale_payee");
  const statuses = [];
  for (let i = 0; i < 4; i += 1) {
    sale.delivered = true;
    statuses.push((await w.call(w.routes.redeliver, "user_payee", { id: "sale_payee" })).status);
  }
  assert.deepEqual(statuses, [200, 200, 200, 429]);
  const keys = new Set(w.state.limits.map(([key]) => key.split(":").slice(0, 2).join(":")));
  assert.deepEqual([...keys].sort(), ["redeliver:guild", "redeliver:sale", "redeliver:sale-day", "redeliver:user"]);
  assert.ok(w.state.limits.every(([, options]) => options.failClosed === true));
  assert.ok(sale.nextAttemptAt instanceof Date);
  assert.equal(sale.deliveryAttempts, 0);
});

const actions = (w) => w.events.map((event) => event.action);
const noticeTargets = (w) => w.notices.map((notice) => [notice.discordUserId, notice.kind]);

test("every successful payout change writes exactly one audit row in the same step", async () => {
  const w = await world({ ownerId: null });
  assert.equal((await w.call(w.routes.payouts, "user_discord_owner", { body: { action: "claim" } })).status, 200);
  assert.equal((await w.call(w.routes.payouts, "user_discord_owner", { body: { action: "offer", discordUserId: "100000000000000003" } })).status, 200);
  assert.equal((await w.call(w.routes.payouts, "user_discord_owner", { body: { action: "cancel" } })).status, 200);
  assert.equal((await w.call(w.routes.payouts, "user_discord_owner", { body: { action: "cancel" } })).status, 200);
  assert.equal((await w.call(w.routes.payouts, "user_discord_owner", { body: { action: "offer", discordUserId: "100000000000000003" } })).status, 200);
  assert.equal((await w.call(w.routes.payouts, "user_payee", { body: { action: "decline" } })).status, 200);
  assert.equal((await w.call(w.routes.payouts, "user_discord_owner", { body: { action: "offer", discordUserId: "100000000000000003" } })).status, 200);
  assert.equal((await w.call(w.routes.payouts, "user_payee", { body: { action: "accept" } })).status, 200);
  assert.equal((await w.call(w.routes.payouts, "user_discord_owner", { body: { action: "claim", confirm: true } })).status, 200);

  assert.deepEqual(actions(w), ["claim", "offer", "cancel", "offer", "decline", "offer", "accept", "claim"]);
  const pick = ({ action, actorId, fromUserId, toUserId }) => ({ action, actorId, fromUserId, toUserId });
  assert.deepEqual(w.events.map(pick), [
    { action: "claim", actorId: "user_discord_owner", fromUserId: null, toUserId: "user_discord_owner" },
    { action: "offer", actorId: "user_discord_owner", fromUserId: "user_discord_owner", toUserId: "user_payee" },
    { action: "cancel", actorId: "user_discord_owner", fromUserId: "user_discord_owner", toUserId: "user_payee" },
    { action: "offer", actorId: "user_discord_owner", fromUserId: "user_discord_owner", toUserId: "user_payee" },
    { action: "decline", actorId: "user_payee", fromUserId: "user_discord_owner", toUserId: "user_payee" },
    { action: "offer", actorId: "user_discord_owner", fromUserId: "user_discord_owner", toUserId: "user_payee" },
    { action: "accept", actorId: "user_payee", fromUserId: "user_discord_owner", toUserId: "user_payee" },
    { action: "claim", actorId: "user_discord_owner", fromUserId: "user_payee", toUserId: "user_discord_owner" },
  ]);
  assert.ok(w.events.every((event) => event.guildId === GUILD));
});

test("an expired handover is audited once when it is noticed", async () => {
  const w = await world({
    ownerId: "user_payee",
    pendingOwnerId: "user_manager",
    pendingOwnerAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
  });
  assert.equal((await w.call(w.routes.payouts, "user_manager", { body: { action: "accept" } })).status, 403);
  assert.equal((await w.call(w.routes.payouts, "user_manager", { body: { action: "decline" } })).status, 403);
  assert.deepEqual(actions(w), ["expire"]);
  assert.equal(w.events[0].actorId, null);
  assert.equal(w.events[0].fromUserId, "user_payee");
  assert.equal(w.events[0].toUserId, "user_manager");
  assert.equal(w.guild().pendingOwnerId, null);
  assert.deepEqual(noticeTargets(w), [["100000000000000003", "payouts_offer_expired"]]);
});

test("a payout change that loses the race writes no audit row and no notice", async () => {
  const lostClaim = await world({ ownerId: null });
  lostClaim.state.beforeOwnerWrite = (guilds) => {
    guilds.get(GUILD).ownerId = "user_payee";
  };
  assert.equal((await lostClaim.call(lostClaim.routes.payouts, "user_discord_owner", { body: { action: "claim" } })).status, 409);
  assert.deepEqual(lostClaim.events, []);
  assert.deepEqual(lostClaim.notices, []);

  const lostAccept = await world({ ownerId: "user_payee", pendingOwnerId: "user_manager", pendingOwnerAt: new Date() });
  lostAccept.state.beforeOwnerWrite = (guilds) => {
    guilds.get(GUILD).pendingOwnerAt = new Date(Date.now() + 1000);
  };
  assert.equal((await lostAccept.call(lostAccept.routes.payouts, "user_manager", { body: { action: "accept" } })).status, 409);
  assert.deepEqual(lostAccept.events, []);
  assert.deepEqual(lostAccept.notices, []);

  const lostCancel = await world({ ownerId: "user_payee", pendingOwnerId: "user_manager", pendingOwnerAt: new Date() });
  lostCancel.state.beforeAnyWrite = (guilds) => {
    Object.assign(guilds.get(GUILD), { ownerId: "user_manager", pendingOwnerId: null, pendingOwnerAt: null });
  };
  assert.equal((await lostCancel.call(lostCancel.routes.payouts, "user_payee", { body: { action: "cancel" } })).status, 409);
  assert.deepEqual(lostCancel.events, []);
});

test("two concurrent accepts move payouts once and write exactly one audit row", async () => {
  const w = await world({ ownerId: "user_payee", pendingOwnerId: "user_manager", pendingOwnerAt: new Date() });
  const results = await Promise.all([
    w.call(w.routes.payouts, "user_manager", { body: { action: "accept" } }),
    w.call(w.routes.payouts, "user_manager", { body: { action: "accept" } }),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  assert.deepEqual(actions(w), ["accept"]);
  assert.equal(w.guild().ownerId, "user_manager");
  assert.equal(w.notices.length, 2);
  assert.equal(w.state.notified.length, 1);
});

test("both payout recipients are told by DM when payouts move, and the target when offered", async () => {
  const w = await world({ ownerId: "user_payee" });
  await w.call(w.routes.payouts, "user_discord_owner", { body: { action: "claim", confirm: true } });
  assert.deepEqual(noticeTargets(w), [
    ["100000000000000003", "payouts_moved"],
    ["100000000000000001", "payouts_received"],
  ]);
  assert.equal(w.state.notified.length, 1);

  await w.call(w.routes.payouts, "user_discord_owner", { body: { action: "offer", discordUserId: "100000000000000002" } });
  assert.deepEqual(noticeTargets(w).at(-1), ["100000000000000002", "payouts_offered"]);

  await w.call(w.routes.payouts, "user_manager", { body: { action: "accept" } });
  assert.deepEqual(noticeTargets(w).slice(-2), [
    ["100000000000000001", "payouts_moved"],
    ["100000000000000002", "payouts_received"],
  ]);

  for (const notice of w.notices) {
    assert.match(notice.body, /quickpay/);
    assert.doesNotMatch(`${notice.title} ${notice.body}`, /@|acct_|user_|whsec|sk_/);
  }
});

test("only the financial owner and the Discord server owner can read payout history", async () => {
  const w = await world({ ownerId: "user_payee" });
  await w.call(w.routes.payouts, "user_payee", { body: { action: "offer", discordUserId: "100000000000000002" } });

  const payee = await w.call(w.routes.payouts, "user_payee", { method: "GET" });
  assert.equal(payee.status, 200);
  assert.deepEqual(payee.body.events.map((event) => event.action), ["offer"]);
  assert.deepEqual(payee.body.events[0].actor, { name: "user_payee name", you: true });
  assert.deepEqual(payee.body.events[0].to, { name: "user_manager name", you: false });
  assert.equal(JSON.stringify(payee.body).includes("user_payee\""), false);

  const owner = await w.call(w.routes.payouts, "user_discord_owner", { method: "GET" });
  assert.equal(owner.status, 200);
  assert.equal(owner.body.events.length, 1);

  const manager = await w.call(w.routes.payouts, "user_manager", { method: "GET" });
  assert.equal(manager.status, 403);
  assert.equal(manager.body.events, undefined);

  const outsider = await w.call(w.routes.payouts, "user_outsider", { method: "GET" });
  assert.equal(outsider.status, 404);

  const anonymous = await w.call(w.routes.payouts, null, { method: "GET" });
  assert.equal(anonymous.status, 401);
});

test("handover offers and cancels are throttled per server and per account, and repeats do not stack DMs", async () => {
  const w = await world({ ownerId: "user_payee" });
  const statuses = [];
  for (let i = 0; i < 12; i += 1) {
    statuses.push((await w.call(w.routes.payouts, "user_payee", { body: { action: "offer", discordUserId: "100000000000000002" } })).status);
  }
  assert.deepEqual(statuses, [...Array(10).fill(200), 429, 429]);
  assert.equal(w.events.length, 10);
  assert.equal(w.notices.filter((notice) => notice.kind === "payouts_offered").length, 1);
  const keys = new Set(w.state.limits.map(([key]) => key.split(":").slice(0, 3).join(":")));
  assert.deepEqual([...keys].sort(), ["payouts:offer:guild", "payouts:offer:user"]);
  assert.ok(w.state.limits.every(([, options]) => options.failClosed === true));
});

test("other accounts cannot use up the payee's handover budget, and the payee can always cancel its own offer", async () => {
  const w = await world({ ownerId: "user_payee" });
  assert.equal((await w.call(w.routes.payouts, "user_payee", { body: { action: "offer", discordUserId: "100000000000000002" } })).status, 200);
  assert.equal(w.guild().pendingOwnerId, "user_manager");
  for (const attacker of ["user_outsider", "user_manager", "user_discord_owner"]) {
    for (let i = 0; i < 10; i += 1) {
      assert.equal((await w.call(w.routes.payouts, attacker, { body: { action: "cancel" } })).status, 403);
      assert.equal((await w.call(w.routes.payouts, attacker, { body: { action: "offer", discordUserId: "100000000000000004" } })).status, 403);
    }
  }
  for (let i = 0; i < 10; i += 1) {
    assert.equal((await w.call(w.routes.payouts, "user_payee", { body: { action: "offer", discordUserId: "12" } })).status, 400);
  }
  const cancelled = await w.call(w.routes.payouts, "user_payee", { body: { action: "cancel" } });
  assert.equal(cancelled.status, 200);
  assert.equal(w.guild().pendingOwnerId, null);
  assert.equal((await w.call(w.routes.payouts, "user_payee", { body: { action: "offer", discordUserId: "100000000000000004" } })).status, 200);
  assert.equal(w.guild().pendingOwnerId, "user_outsider");
  assert.equal(w.state.limitCounts.get("payouts:offer:guild:" + w.guild().id), 2);
});

test("server names in payout DMs lose mentions and links", async () => {
  const w = await world({ ownerId: "user_payee" });
  w.guild().name = "Free nitro @everyone <@&123456789012345678> https://evil.example/x discord.gg/abc [click](http://x.y)";
  await w.call(w.routes.payouts, "user_payee", { body: { action: "offer", discordUserId: "100000000000000002" } });
  const body = w.notices.at(-1).body;
  assert.doesNotMatch(body, /@|https?:|discord\.gg|evil\.example|<|\]|\(/);
  assert.match(body, /Free nitro everyone/);
});

test("payout history shows at most the last 20 changes, newest first", async () => {
  const w = await world({ ownerId: "user_payee" });
  for (let i = 0; i < 12; i += 1) {
    w.state.limitCounts.clear();
    await w.call(w.routes.payouts, "user_payee", { body: { action: "offer", discordUserId: "100000000000000002" } });
    await w.call(w.routes.payouts, "user_payee", { body: { action: "cancel" } });
  }
  assert.equal(w.events.length, 24);
  const res = await w.call(w.routes.payouts, "user_payee", { method: "GET" });
  assert.equal(res.body.events.length, 20);
  assert.equal(res.body.events[0].action, "cancel");
  assert.equal(res.body.events[0].id, w.events.at(-1).id);
});

test("a Manage Server user's payout attempts change nothing and leave no audit row or notice", async () => {
  const w = await world({ ownerId: "user_payee", pendingOwnerId: "user_outsider", pendingOwnerAt: new Date() });
  for (const body of [
    { action: "claim", confirm: true },
    { action: "offer", discordUserId: "100000000000000002" },
    { action: "cancel" },
    { action: "accept" },
    { action: "decline" },
  ]) {
    const res = await w.call(w.routes.payouts, "user_manager", { body });
    assert.equal(res.status, 403, JSON.stringify(body));
  }
  assert.deepEqual(w.events, []);
  assert.deepEqual(w.notices, []);
  assert.equal(w.guild().ownerId, "user_payee");
  assert.equal(w.guild().pendingOwnerId, "user_outsider");
});
