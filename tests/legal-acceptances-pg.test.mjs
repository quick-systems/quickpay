import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, test } from "node:test";

import pg from "pg";

import { isLocalDatabase } from "../src/lib/database-config.mjs";
import { legalContent, legalModule } from "./legal-helpers.mjs";

const url = process.env.QP_TEST_DATABASE_URL;
const skip = !url ? "set QP_TEST_DATABASE_URL to a local scratch database with every quickpay migration applied" : false;
const tag = randomBytes(5).toString("hex");
const USER = `user_t${tag}legal`;

const EXPORT_KEYS = [
  "account",
  "linkedAccounts",
  "sessions",
  "credentials",
  "withdrawals",
  "shops",
  "shopMemberships",
  "shopInvitesReceived",
  "shopInvitesSent",
  "guilds",
  "guildHandovers",
  "payoutEvents",
  "websites",
  "sales",
  "purchases",
  "storePurchases",
  "payLinks",
  "notices",
  "deletions",
  "legalAcceptances",
  "themeDrafts",
  "themeSubmissions",
  "themeEvents",
  "adminAuditAboutYou",
  "githubConnection",
];

let pool;
let prisma;

async function rolledBack(work) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const q = async (sql, params = []) => (await client.query(sql, params)).rows;
    return await work(q);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
}

async function seller(q, id) {
  await q(`INSERT INTO quicksystems.users (id, email, "updatedAt") VALUES ($1, $2, now())`, [id, `${id}@example.test`]);
}

before(async () => {
  if (skip) return;
  assert.ok(isLocalDatabase(new URL(url)), "QP_TEST_DATABASE_URL must point at a local database");
  pool = new pg.Pool({ connectionString: url, max: 3 });
  const { PrismaClient } = await import("@prisma/client");
  const { PrismaPg } = await import("@prisma/adapter-pg");
  prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, max: 2 }) });
  await pool.query(`INSERT INTO quicksystems.users (id, email, "updatedAt") VALUES ($1, $2, now())`, [USER, `${USER}@example.test`]);
});

after(async () => {
  if (skip) return;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`DELETE FROM quicksystems.legal_acceptances WHERE "userId" = $1`, [USER]);
    await client.query(`ALTER TABLE quicksystems.users DISABLE TRIGGER users_block_delete`);
    await client.query(`DELETE FROM quicksystems.users WHERE id = $1`, [USER]);
    await client.query(`ALTER TABLE quicksystems.users ENABLE TRIGGER users_block_delete`);
    await client.query("COMMIT");
  } finally {
    client.release();
    await prisma?.$disconnect();
    await pool?.end();
  }
});

test("the migration created legal_acceptances with its constraints and no IP column", { skip }, async () => {
  const columns = (await pool.query(`SELECT column_name FROM information_schema.columns WHERE table_schema = 'quicksystems' AND table_name = 'legal_acceptances' ORDER BY ordinal_position`)).rows.map((r) => r.column_name);
  assert.deepEqual(columns, ["id", "userId", "app", "document", "version", "acceptedAt"]);
  const applied = (await pool.query(`SELECT 1 FROM quicksystems._prisma_migrations WHERE migration_name = '20261201200000_legal_acceptances' AND finished_at IS NOT NULL`)).rowCount;
  assert.equal(applied, 1);

  await rolledBack(async (q) => {
    const user = `user_t${tag}c`;
    await seller(q, user);
    const [row] = await q(`INSERT INTO quicksystems.legal_acceptances ("userId", app, document, version) VALUES ($1, 'quickpay', 'terms', '2026-12-01') RETURNING id, "acceptedAt"`, [user]);
    assert.match(row.id, /^lacc_[0-9a-f]{16}$/);
    assert.ok(row.acceptedAt instanceof Date);
    await q(`INSERT INTO quicksystems.legal_acceptances ("userId", app, document, version) VALUES ($1, 'quickshop', 'terms', '2026-12-01')`, [user]);
    await q(`INSERT INTO quicksystems.legal_acceptances ("userId", app, document, version) VALUES ($1, 'quickpay', 'terms', '2027-01-01')`, [user]);
    for (const [sql, code] of [
      [`INSERT INTO quicksystems.legal_acceptances ("userId", app, document, version) VALUES ($1, 'quickpay', 'terms', '2026-12-01')`, "23505"],
      [`INSERT INTO quicksystems.legal_acceptances ("userId", app, document, version) VALUES ($1, 'other', 'terms', '2026-12-01')`, "23514"],
      [`INSERT INTO quicksystems.legal_acceptances ("userId", app, document, version) VALUES ($1, 'quickpay', 'privacy', '2026-12-01')`, "23514"],
      [`INSERT INTO quicksystems.legal_acceptances ("userId", app, document, version) VALUES ($1, 'quickpay', 'dpa', '')`, "23514"],
      [`INSERT INTO quicksystems.legal_acceptances ("userId", app, document, version) VALUES ($1 || 'missing', 'quickpay', 'dpa', '2026-12-01')`, "23503"],
    ]) {
      await q("SAVEPOINT s");
      await assert.rejects(() => q(sql, [user]), (error) => error.code === code);
      await q("ROLLBACK TO SAVEPOINT s");
    }
  });
});

test("the data export keeps every earlier key and adds the user's acceptances", { skip }, async () => {
  await rolledBack(async (q) => {
    const user = `user_t${tag}e`;
    const other = `user_t${tag}o`;
    await seller(q, user);
    await seller(q, other);
    await q(`INSERT INTO quicksystems.legal_acceptances ("userId", app, document, version, "acceptedAt") VALUES ($1, 'quickpay', 'terms', '2026-12-01', '2026-12-01T10:00:00Z'), ($1, 'quickshop', 'dpa', '2026-12-01', '2026-12-02T10:00:00Z'), ($2, 'quickpay', 'terms', '2026-12-01', now())`, [user, other]);
    const [{ data }] = await q(`SELECT quicksystems.account_data_export($1) AS data`, [user]);
    assert.deepEqual(Object.keys(data).sort(), [...EXPORT_KEYS].sort());
    assert.deepEqual(data.legalAcceptances.map((a) => [a.app, a.document, a.version]), [["quickpay", "terms", "2026-12-01"], ["quickshop", "dpa", "2026-12-01"]]);
    assert.ok(data.legalAcceptances.every((a) => Object.keys(a).sort().join() === "acceptedAt,app,document,version"));
  });
});

test("account deletion is never blocked by acceptances and keeps them as the record of the contract", { skip }, async () => {
  await rolledBack(async (q) => {
    const user = `user_t${tag}d`;
    const bare = `user_t${tag}b`;
    await seller(q, user);
    await seller(q, bare);
    await q(`INSERT INTO quicksystems.legal_acceptances ("userId", app, document, version) VALUES ($1, 'quickpay', 'terms', '2026-12-01'), ($1, 'quickpay', 'seller_terms', '2026-12-01')`, [user]);
    assert.deepEqual((await q(`SELECT quicksystems.account_deletion_blockers($1) AS b`, [bare]))[0].b, []);
    assert.equal((await q(`SELECT quicksystems.account_deletion_execute($1, 'quickpay') AS r`, [bare]))[0].r.status, "ok");
    assert.equal((await q(`SELECT quicksystems.account_deletion_execute($1, 'quickpay') AS r`, [user]))[0].r.status, "ok");
    const kept = await q(`SELECT document FROM quicksystems.legal_acceptances WHERE "userId" = $1 ORDER BY document`, [user]);
    assert.deepEqual(kept.map((r) => r.document), ["seller_terms", "terms"]);
    const [{ data }] = await q(`SELECT quicksystems.account_data_export($1) AS data`, [user]);
    assert.equal(data.legalAcceptances.length, 2);
    assert.match(data.account.email, /@deleted\.invalid$/);
  });
});

test("the gate and the accept path work against the real table, and a version bump needs a new acceptance", { skip }, async () => {
  const env = { LEGAL_V2_PUBLISHED: "true" };
  const legal = await legalModule(prisma, env);
  const content = await legalContent();
  const blocked = await legal.legalGate(USER, ["terms", "seller_terms", "dpa"]);
  assert.equal(blocked.status, 409);
  await legal.recordAcceptances(USER, ["terms", "seller_terms", "dpa"]);
  await legal.recordAcceptances(USER, ["terms"]);
  assert.equal(await legal.legalGate(USER, ["terms", "seller_terms", "dpa"]), null);
  const rows = await prisma.legalAcceptance.findMany({ where: { userId: USER }, orderBy: { document: "asc" } });
  assert.deepEqual(rows.map((r) => [r.app, r.document, r.version]), [
    ["quickpay", "dpa", content.currentVersion("dpa")],
    ["quickpay", "seller_terms", content.currentVersion("seller_terms")],
    ["quickpay", "terms", content.currentVersion("terms")],
  ]);
  await prisma.legalAcceptance.updateMany({ where: { userId: USER, document: "terms" }, data: { version: "2020-01-01" } });
  const again = await legal.legalGate(USER, ["terms", "seller_terms", "dpa"]);
  assert.equal(again.status, 409);
  assert.deepEqual((await again.json()).documents.map((d) => d.id), ["terms"]);
});
