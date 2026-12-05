import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash, createPrivateKey, createSign, randomBytes } from "node:crypto";
import { access, readFile } from "node:fs/promises";
import { test } from "node:test";
import { promisify } from "node:util";

import pg from "pg";

import { loadModule } from "./helpers.mjs";

const run = promisify(execFile);
const ORIGIN = "http://localhost";
const ADMIN = { id: "user_qpadmin", name: "Admin", discordUsername: "qpadmin", deletedAt: null };
const ENV_ADMIN = { id: "user_qpenv", name: "Env", discordUsername: "qpenv", deletedAt: null };
const STRANGER = { id: "user_qpstranger", name: "Stranger", discordUsername: "stranger", deletedAt: null };
const AUTHOR = { id: "user_qpauthor", name: "Author", discordUsername: "author", deletedAt: null };

const SHARED = [
  "src/lib/theme-admin.js",
  "src/lib/theme-review.js",
  "src/lib/theme-github-app.js",
  "src/lib/theme-contract.js",
  "src/lib/theme-css.js",
  "src/lib/theme-schema.js",
  "src/components/admin/ThemeAdmin.js",
  "src/components/PreviewGallery.js",
  "src/lib/gallery.js",
  "src/lib/theme-admin-view.js",
  "src/lib/theme-previews.js",
  "src/app/api/admin/themes/route.js",
  "src/app/api/admin/themes/[id]/route.js",
  "src/app/api/admin/theme-submissions/[id]/route.js",
  "src/app/api/admin/theme-app/route.js",
];

const FINANCE_MODELS = [
  "order",
  "sale",
  "saleDispute",
  "withdrawal",
  "payLink",
  "guildPayoutEvent",
  "guildProduct",
  "guild",
  "voucher",
  "promoCode",
  "discountCode",
  "productCode",
  "product",
  "credential",
  "checkoutButton",
  "website",
  "userNotice",
  "githubConnection",
];
const ALLOWED_MODELS = ["user", "account", "adminRole", "adminAuditLog", "theme", "themeSubmission", "themeEvent", "themeSlug", "themeDraft", "shop"];
const MONEY_FIELDS = /balance|stripe|fee|price|amount|payout|email|accountType|deleteToken/i;

const globals = (env = {}, extra = {}) => ({
  process: { env },
  TextEncoder,
  TextDecoder,
  AbortSignal,
  URL,
  structuredClone,
  fetch: async () => {
    throw new Error("Unexpected network call in a test");
  },
  ...extra,
});

async function engine(env = {}, extra = {}) {
  const g = globals(env, extra);
  const contract = await loadModule("src/lib/theme-contract.js", {}, g);
  const css = await loadModule("src/lib/theme-css.js", { "@/lib/theme-contract": contract }, g);
  const schema = await loadModule("src/lib/theme-schema.js", { "@/lib/theme-contract": contract, "@/lib/theme-css": css }, g);
  const admin = await loadModule("src/lib/theme-admin.js", {}, g);
  const previews = await loadModule("src/lib/theme-previews.js", {}, g);
  const githubApp = await loadModule("src/lib/theme-github-app.js", { "node:crypto": { createPrivateKey, createSign } }, g);
  const review = await loadModule(
    "src/lib/theme-review.js",
    { "node:crypto": { createHash }, "@/lib/theme-admin": admin, "@/lib/theme-css": css, "@/lib/theme-github-app": githubApp, "@/lib/theme-previews": previews, "@/lib/theme-schema": schema },
    g
  );
  const sameOrigin = await loadModule("src/lib/same-origin.js", {}, g);
  return { schema, admin, review, sameOrigin, githubApp, g };
}

function memoryDb() {
  const tables = {
    user: [ADMIN, ENV_ADMIN, STRANGER, AUTHOR].map((user) => ({ ...user, balance: 100, email: `${user.id}@example.test` })),
    account: [],
    adminRole: [{ userId: ADMIN.id, role: "themes_admin" }],
    adminAuditLog: [],
    theme: [],
    themeSubmission: [],
    themeEvent: [],
    themeSlug: [],
    themeDraft: [],
    shop: [{ id: "shop_1", theme: "aurora", ownerId: AUTHOR.id }],
  };
  const touched = new Map();
  const note = (name, method, args) => {
    if (!touched.has(name)) touched.set(name, []);
    touched.get(name).push({ method, args });
  };
  let seq = 0;
  const matches = (row, where = {}) =>
    Object.entries(where).every(([key, cond]) => {
      if (key === "userId_role") return row.userId === cond.userId && row.role === cond.role;
      if (cond && typeof cond === "object" && !(cond instanceof Date)) {
        if ("in" in cond) return cond.in.includes(row[key]);
        if ("not" in cond) return (row[key] ?? null) !== cond.not;
      }
      return (row[key] ?? null) === (cond ?? null);
    });
  const pick = (name, row, select) => {
    if (!select) return structuredClone(row);
    const out = {};
    for (const [key, value] of Object.entries(select)) {
      if (value === true) out[key] = structuredClone(row[key] ?? null);
      else if (key === "owner") out.owner = pick("user", tables.user.find((user) => user.id === row.ownerId) ?? {}, value.select);
    }
    return out;
  };
  const model = (name) => {
    const rows = tables[name];
    return {
      findUnique: async (args) => (note(name, "findUnique", args), rows.find((row) => matches(row, args.where)) ? pick(name, rows.find((row) => matches(row, args.where)), args.select) : null),
      findFirst: async (args) => (note(name, "findFirst", args), rows.find((row) => matches(row, args.where)) ? pick(name, rows.find((row) => matches(row, args.where)), args.select) : null),
      findMany: async (args = {}) => (note(name, "findMany", args), rows.filter((row) => matches(row, args.where)).map((row) => pick(name, row, args.select))),
      count: async (args = {}) => (note(name, "count", args), rows.filter((row) => matches(row, args.where)).length),
      groupBy: async (args) => {
        note(name, "groupBy", args);
        const counts = new Map();
        for (const row of rows.filter((item) => matches(item, args.where))) counts.set(row[args.by[0]], (counts.get(row[args.by[0]]) ?? 0) + 1);
        return [...counts].map(([value, count]) => ({ [args.by[0]]: value, _count: { _all: count } }));
      },
      create: async (args) => {
        note(name, "create", args);
        const row = { id: `${name}${++seq}`, createdAt: new Date(Date.now() + seq), ...structuredClone(args.data) };
        rows.push(row);
        return row;
      },
      createMany: async (args) => {
        note(name, "createMany", args);
        for (const data of args.data) rows.push({ id: `${name}${++seq}`, createdAt: new Date(Date.now() + seq), ...structuredClone(data) });
        return { count: args.data.length };
      },
      update: async (args) => {
        note(name, "update", args);
        const row = rows.find((item) => matches(item, args.where));
        Object.assign(row, structuredClone(args.data));
        return pick(name, row, args.select);
      },
      updateMany: async (args) => {
        note(name, "updateMany", args);
        const hit = rows.filter((row) => matches(row, args.where));
        for (const row of hit) Object.assign(row, structuredClone(args.data));
        return { count: hit.length };
      },
      upsert: async (args) => {
        note(name, "upsert", args);
        const row = rows.find((item) => matches(item, args.where));
        if (row) Object.assign(row, structuredClone(args.update));
        else rows.push(structuredClone(args.create));
        return {};
      },
    };
  };
  const models = Object.fromEntries(Object.keys(tables).map((name) => [name, model(name)]));
  const prisma = new Proxy(models, {
    get(target, prop) {
      if (prop === "$transaction") return async (fn) => fn(prisma);
      if (prop === "then") return undefined;
      if (typeof prop === "string" && !Object.hasOwn(target, prop)) throw new Error(`theme admin touched prisma.${prop}`);
      return target[prop];
    },
  });
  return { prisma, tables, touched };
}

async function quickpayAdmin({ user = ADMIN, env = {}, limited = false } = {}) {
  const fullEnv = { NEXTAUTH_URL: ORIGIN, ADMIN_THEME_USER_IDS: ENV_ADMIN.id, ...env };
  const { review, admin, sameOrigin, schema, githubApp, g } = await engine(fullEnv);
  const db = memoryDb();
  const current = { session: user ? { user: { id: user.id } } : null };
  const limits = [];
  const server = await loadModule(
    "src/lib/theme-admin-server.js",
    {
      "next-auth": { getServerSession: async () => current.session },
      "@/lib/auth": { authOptions: {} },
      "@/lib/prisma": { prisma: db.prisma },
      "@/lib/rate-limit": {
        rateLimit: async (key, options) => {
          limits.push({ key, options });
          return limited ? { ok: false, retryAfter: 9 } : { ok: true, retryAfter: 0 };
        },
      },
      "@/lib/same-origin": sameOrigin,
      "@/lib/theme-admin": admin,
      "@/lib/theme-github-app": githubApp,
      "@/lib/theme-review": review,
    },
    g
  );
  const deps = { "@/lib/theme-admin-server": server, "@/lib/theme-review": review };
  const overview = await loadModule("src/app/api/admin/themes/route.js", deps, g);
  const theme = await loadModule("src/app/api/admin/themes/[id]/route.js", deps, g);
  const submission = await loadModule("src/app/api/admin/theme-submissions/[id]/route.js", deps, g);
  const params = (id) => ({ params: Promise.resolve({ id }) });
  const post = (path, body, headers = { origin: ORIGIN }) =>
    new Request(`${ORIGIN}${path}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  const get = (path) => new Request(`${ORIGIN}${path}`);
  return {
    db,
    limits,
    review,
    schema,
    as: (who) => {
      current.session = who ? { user: { id: who.id } } : null;
    },
    api: {
      overview: () => overview.GET(get("/api/admin/themes")),
      theme: (id) => theme.GET(get(`/api/admin/themes/${id}`), params(id)),
      themeAction: (id, body, headers) => theme.POST(post(`/api/admin/themes/${id}`, body, headers), params(id)),
      submission: (id) => submission.GET(get(`/api/admin/theme-submissions/${id}`), params(id)),
      act: (id, body, headers) => submission.POST(post(`/api/admin/theme-submissions/${id}`, body, headers), params(id)),
    },
  };
}

function seed(t) {
  const theme = t.schema.defaultTheme();
  theme.meta = { ...theme.meta, name: "Night Market", version: "1.2.0", author: "octo", submissionId: "sub000000001abc" };
  const checked = t.review.canonicalTheme(theme);
  assert.ok(checked.ok);
  t.db.tables.theme.push({
    id: "aurora",
    name: "Aurora",
    author: "quick systems",
    image: null,
    data: t.schema.storedThemeData(checked.theme, {}),
    proOnly: false,
    source: "github",
    status: "published",
    visibility: "public",
    premiumManaged: false,
    createdAt: new Date(),
  });
  t.db.tables.themeSlug.push({ slug: "night-market", ownerId: AUTHOR.id });
  t.db.tables.themeSubmission.push({
    id: "sub000000001abc",
    draftId: null,
    ownerId: AUTHOR.id,
    slug: "night-market",
    version: "1.2.0",
    status: "submitted",
    validation: { ok: true },
    snapshot: checked.theme,
    prNumber: 7,
    prUrl: "https://github.com/quick-systems/quickshop-themes/pull/7",
    prState: "open",
    createdAt: new Date(),
  });
  return checked.hash;
}

test("quickpay ships the same theme admin modules, routes and panel as quickshop", async () => {
  const quickshop = new URL("../../quickshop/", import.meta.url);
  try {
    await access(quickshop);
  } catch {
    return;
  }
  for (const file of SHARED) {
    const here = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
    const there = await readFile(new URL(file, quickshop), "utf8");
    assert.equal(here, there, `${file} differs between quickpay and quickshop`);
  }
  const server = await readFile(new URL("../src/lib/theme-admin-server.js", import.meta.url), "utf8");
  const shopServer = await readFile(new URL("src/lib/theme-admin-server.js", quickshop), "utf8");
  const normalise = (source) =>
    source
      .replace('import { rateLimit } from "@/lib/rate-limit";', "")
      .replace('import { rateLimit } from "@/lib/ratelimit";', "")
      .replace(/ADMIN_APP = "(quickpay|quickshop)"/, "ADMIN_APP")
      .replace(/const limit = await rateLimit\([^\n]+\n/, "");
  assert.equal(normalise(server), normalise(shopServer));
});

test("quickpay theme admin authorisation matches quickshop: role, bootstrap allowlist, never the stats password", async () => {
  for (const [who, status] of [
    [null, 401],
    [STRANGER, 403],
    [ADMIN, 200],
    [ENV_ADMIN, 200],
  ]) {
    const t = await quickpayAdmin({ user: who });
    assert.equal((await t.api.overview()).status, status, who?.id ?? "anonymous");
  }
  const t = await quickpayAdmin({ user: null });
  const res = await t.api.themeAction("aurora", { action: "hide" }, { origin: ORIGIN, cookie: "qp_admin=1.abc" });
  assert.equal(res.status, 401);
  for (const file of ["src/lib/theme-admin-server.js", "src/app/admin/themes/page.js", "src/app/api/admin/themes/route.js"]) {
    const source = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /admin-auth|admin-stats|qp_admin|ADMIN_PASSWORD/, file);
  }
});

test("quickpay theme admin mutations need same origin, are rate limited and write quickpay audit rows", async () => {
  const t = await quickpayAdmin();
  seed(t);
  assert.equal((await t.api.themeAction("aurora", { action: "hide" }, {})).status, 403);
  assert.equal((await t.api.themeAction("aurora", { action: "hide" }, { origin: "https://evil.example" })).status, 403);
  assert.equal(t.db.tables.theme[0].status, "published");
  const res = await t.api.themeAction("aurora", { action: "hide" });
  assert.equal(res.status, 200);
  assert.equal(t.limits.at(-1).key, `theme-admin:${ADMIN.id}`);
  assert.deepEqual({ ...t.limits.at(-1).options }, { limit: 60, windowMs: 600000, failClosed: true });
  const audit = t.db.tables.adminAuditLog.at(-1);
  assert.deepEqual([audit.actorId, audit.app, audit.action, audit.targetId], [ADMIN.id, "quickpay", "theme_hide", "aurora"]);
  assert.equal(t.db.tables.themeEvent.at(-1).actorKind, "admin");

  assert.equal((await t.api.act("sub000000001abc", { action: "reject" })).status, 400);
  assert.equal((await t.api.act("sub000000001abc", { action: "start_review" })).status, 200);
  assert.equal(t.db.tables.adminAuditLog.at(-1).action, "submission_start_review");
  assert.equal(t.db.tables.adminAuditLog.at(-1).app, "quickpay");

  const limited = await quickpayAdmin({ limited: true });
  seed(limited);
  const blocked = await limited.api.themeAction("aurora", { action: "hide" });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get("retry-after"), "9");
});

test("the quickpay themes section never touches orders, payouts, sales or other finance data", async () => {
  const t = await quickpayAdmin();
  const hash = seed(t);
  await t.api.overview();
  await t.api.theme("aurora");
  await t.api.submission("sub000000001abc");
  for (const body of [
    { action: "start_review" },
    { action: "reject", reason: "Contrast is too low on buttons" },
  ]) {
    assert.equal((await t.api.act("sub000000001abc", body)).status, 200, body.action);
  }
  const merge = await t.api.act("sub000000001abc", { action: "approve_merge", headSha: "e".repeat(40), snapshotHash: hash });
  assert.equal(merge.status, 409);
  assert.equal((await merge.json()).code, "status");
  assert.equal(t.db.tables.adminAuditLog.at(-1).app, "quickpay");
  for (const body of [
    { action: "set_premium", proOnly: true },
    { action: "set_visibility", visibility: "unlisted" },
    { action: "edit_metadata", name: "Aurora 2", tags: ["night"] },
    { action: "hide" },
    { action: "withdraw" },
    { action: "restore" },
  ]) {
    assert.equal((await t.api.themeAction("aurora", body)).status, 200, body.action);
  }
  const overview = await (await t.api.overview()).json();
  assert.equal(overview.themes.find((theme) => theme.id === "aurora").shops, 1);

  const models = [...t.db.touched.keys()];
  for (const name of models) assert.ok(ALLOWED_MODELS.includes(name), `touched ${name}`);
  for (const name of FINANCE_MODELS) assert.ok(!models.includes(name), `touched ${name}`);
  for (const call of t.db.touched.get("user") ?? []) {
    assert.equal(call.method === "findUnique" || call.method === "findMany", true);
    assert.ok(call.args.select, "user reads always select fields");
    for (const key of Object.keys(call.args.select)) assert.doesNotMatch(key, MONEY_FIELDS);
  }
  for (const call of t.db.touched.get("shop") ?? []) {
    assert.ok(["groupBy", "count"].includes(call.method), call.method);
  }
  const body = JSON.stringify(overview);
  assert.doesNotMatch(body, /balance|example\.test|stripe/i);

  const sources = ["src/lib/theme-admin-server.js", "src/lib/theme-review.js", "src/lib/theme-admin.js", "src/app/admin/themes/page.js"];
  for (const file of sources) {
    const source = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
    const imports = [...source.matchAll(/from "([^"]+)"/g)].map((match) => match[1]);
    for (const specifier of imports) {
      assert.match(specifier, /^(next-auth|node:crypto|@\/lib\/(auth|prisma|rate-limit|same-origin|theme-admin|theme-admin-server|theme-review|theme-css|theme-github-app|theme-previews|theme-schema)|@\/components\/admin\/ThemeAdmin)$/, `${file} imports ${specifier}`);
    }
  }
});

test("grant-admin-role parses arguments strictly and refuses production looking URLs", async () => {
  const script = await import("../scripts/grant-admin-role.mjs");
  assert.equal(script.parseArgs(["123456789012345678"]).commit, false);
  assert.deepEqual(
    { ...script.parseArgs(["123456789012345678", "--commit", "--revoke", "--role", "themes_admin"]) },
    { discordId: "123456789012345678", role: "themes_admin", revoke: true, commit: true, yesProduction: false }
  );
  assert.throws(() => script.parseArgs([]), /Discord user id/);
  assert.throws(() => script.parseArgs(["user_abc"]), /Discord user id/);
  assert.throws(() => script.parseArgs(["123456789012345678", "--role", "owner"]), /unknown role/);
  assert.throws(() => script.parseArgs(["123456789012345678", "--force"]), /unknown argument/);
  assert.equal(script.productionLooking("postgresql://postgres@127.0.0.1:5432/impl_quickpay"), false);
  assert.equal(script.productionLooking("postgresql://postgres@localhost:5432/quickpay_prod"), true);
  assert.equal(script.productionLooking("postgresql://u:p@db.supabase.co:5432/postgres"), true);
  assert.equal(script.productionLooking("not a url"), true);

  const env = { PATH: process.env.PATH, DATABASE_URL: "postgresql://u:p@db.example.com:5432/postgres" };
  await assert.rejects(
    run(process.execPath, ["scripts/grant-admin-role.mjs", "123456789012345678", "--commit"], { cwd: new URL("..", import.meta.url), env }),
    (error) => error.code === 1 && /looks like a production database/.test(error.stderr)
  );
  await assert.rejects(
    run(process.execPath, ["scripts/grant-admin-role.mjs", "123456789012345678"], { cwd: new URL("..", import.meta.url), env: { PATH: process.env.PATH } }),
    (error) => error.code === 1 && /DATABASE_URL must be set explicitly/.test(error.stderr)
  );
  const source = await readFile(new URL("../scripts/grant-admin-role.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(source, /dotenv/);
});

const dbUrl = process.env.QUICKPAY_TEST_DATABASE_URL;
const dbSkip = dbUrl ? false : "set QUICKPAY_TEST_DATABASE_URL to a local scratch database with every quickpay migration applied";

test("grant-admin-role grants and revokes on a local database, dry run by default, with audit rows", { skip: dbSkip }, async () => {
  const pool = new pg.Pool({ connectionString: dbUrl });
  const tag = randomBytes(5).toString("hex");
  const userId = `user_t${tag}role`;
  const discordId = `9${Date.now()}`.slice(0, 18);
  const env = { PATH: process.env.PATH, DATABASE_URL: dbUrl, DATABASE_SSL: "disable" };
  const cwd = new URL("..", import.meta.url);
  const script = (...args) => run(process.execPath, ["scripts/grant-admin-role.mjs", discordId, ...args], { cwd, env });
  const roles = async () => (await pool.query(`SELECT "role", "grantedBy" FROM quicksystems.admin_roles WHERE "userId" = $1`, [userId])).rows;
  const audit = async () => (await pool.query(`SELECT "action", "app", "targetType", "detail" FROM quicksystems.admin_audit_log WHERE "targetId" = $1 ORDER BY "createdAt"`, [userId])).rows;
  try {
    await assert.rejects(script(), (error) => /no account is linked/.test(error.stderr));
    await pool.query(`INSERT INTO quicksystems.users (id, email, "updatedAt") VALUES ($1, $2, now())`, [userId, `${userId}@example.test`]);
    await pool.query(
      `INSERT INTO quicksystems.accounts (id, "userId", type, provider, "providerAccountId") VALUES ($1, $2, 'oauth', 'discord', $3)`,
      [`acc_${tag}`, userId, discordId]
    );

    const dry = await script();
    assert.match(dry.stdout, /"change":"grant"/);
    assert.match(dry.stdout, /dry run/);
    assert.deepEqual(await roles(), []);

    await script("--commit");
    assert.deepEqual(await roles(), [{ role: "themes_admin", grantedBy: null }]);
    const again = await script("--commit");
    assert.match(again.stdout, /nothing to change/);
    await assert.rejects(pool.query(`INSERT INTO quicksystems.admin_roles ("userId", "role") VALUES ($1, 'owner')`, [userId]));

    await script("--revoke", "--commit");
    assert.deepEqual(await roles(), []);
    const rows = await audit();
    assert.deepEqual(rows.map((row) => [row.action, row.app, row.targetType]), [
      ["role_granted", "quickpay", "user"],
      ["role_revoked", "quickpay", "user"],
    ]);
    assert.equal(rows[0].detail.discordId, discordId);

    await script("--commit");
    await pool.query(`UPDATE quicksystems.users SET "deletedAt" = now() WHERE id = $1`, [userId]);
    assert.deepEqual(await roles(), []);
    await assert.rejects(script("--commit"), (error) => /is deleted/.test(error.stderr));
  } finally {
    await pool.query(`ALTER TABLE quicksystems.admin_audit_log DISABLE TRIGGER admin_audit_log_append_only`);
    await pool.query(`DELETE FROM quicksystems.admin_audit_log WHERE "targetId" = $1`, [userId]);
    await pool.query(`ALTER TABLE quicksystems.admin_audit_log ENABLE TRIGGER admin_audit_log_append_only`);
    await pool.query(`DELETE FROM quicksystems.accounts WHERE "userId" = $1`, [userId]);
    await pool.query(`ALTER TABLE quicksystems.users DISABLE TRIGGER USER`).catch(() => {});
    await pool.query(`DELETE FROM quicksystems.users WHERE id = $1`, [userId]).catch(() => {});
    await pool.query(`ALTER TABLE quicksystems.users ENABLE TRIGGER USER`).catch(() => {});
    await pool.end();
  }
});
