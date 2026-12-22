import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cp, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";

import pg from "pg";

import { isLocalDatabase } from "../src/lib/database-config.mjs";

const url = process.env.QUICKPAY_TEST_DATABASE_URL;
const skip = !url ? "set QUICKPAY_TEST_DATABASE_URL to a local scratch database on a server where the user may create databases" : false;

const SCRIPT = fileURLToPath(new URL("../scripts/migrate.mjs", import.meta.url));
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const NAME = `qp_fresh_${process.pid}`;

let freshUrl;

function adminClient() {
  return new pg.Client({ connectionString: url });
}

const run = (args, cwd = ROOT) =>
  new Promise((resolve) => {
    execFile(process.execPath, [SCRIPT, ...args], {
      cwd,
      env: { PATH: process.env.PATH, DATABASE_URL: freshUrl, DATABASE_SSL: "disable", DOTENV_CONFIG_PATH: "/dev/null" },
    }, (error, stdout, stderr) => resolve({ code: error ? error.code ?? 1 : 0, stdout, stderr }));
  });

before(async () => {
  if (skip) return;
  const parsed = new URL(url);
  assert.ok(isLocalDatabase(parsed), "QUICKPAY_TEST_DATABASE_URL must point at a local database");
  const client = adminClient();
  await client.connect();
  try {
    await client.query(`DROP DATABASE IF EXISTS "${NAME}"`);
    await client.query(`CREATE DATABASE "${NAME}"`);
  } finally {
    await client.end();
  }
  parsed.pathname = `/${NAME}`;
  parsed.search = "";
  freshUrl = parsed.toString();
});

after(async () => {
  if (skip || !freshUrl) return;
  const client = adminClient();
  await client.connect();
  try {
    await client.query(`DROP DATABASE IF EXISTS "${NAME}" WITH (FORCE)`);
  } finally {
    await client.end();
  }
});

test("every migration applies in order to an empty database and a second run has nothing to do", { skip }, async () => {
  const first = await run([]);
  assert.equal(first.code, 0, first.stdout + first.stderr);
  assert.match(first.stdout, /done: \d+ new, 0 re-applied/);
  const second = await run([]);
  assert.equal(second.code, 0, second.stderr);
  assert.match(second.stdout, /no pending migrations/);
});

test("a fresh database has the columns production gained outside the migration history", { skip }, async () => {
  const client = new pg.Client({ connectionString: freshUrl });
  await client.connect();
  try {
    const { rows } = await client.query(
      `SELECT table_name || '.' || column_name AS name FROM information_schema.columns WHERE table_schema = 'quicksystems'`,
    );
    const names = new Set(rows.map((row) => row.name));
    for (const name of [
      "sales.discordUserId",
      "sales.grantRoleId",
      "sales.delivered",
      "sales.deliveredAt",
      "sales.deliveryMessage",
      "guild_products.deliveryMessage",
      "websites.webhookUrl",
      "websites.webhookSecret",
      "categories.internalIp",
      "orders.serverIp",
    ]) {
      assert.ok(names.has(name), `${name} is missing`);
    }
    const defaults = await client.query(
      `SELECT table_name, column_default FROM information_schema.columns WHERE table_schema = 'quicksystems' AND column_name = 'subscribed' ORDER BY table_name`,
    );
    for (const row of defaults.rows) assert.equal(row.column_default, "false", `${row.table_name}.subscribed default`);
  } finally {
    await client.end();
  }
});

test("the NextAuth Prisma adapter reads a session from a database built by the migrations", { skip }, async () => {
  const { PrismaClient } = await import("@prisma/client");
  const { PrismaPg } = await import("@prisma/adapter-pg");
  const { PrismaAdapter } = await import("@next-auth/prisma-adapter");
  const { databaseConfig } = await import("../src/lib/database-config.mjs");
  const prisma = new PrismaClient({ adapter: new PrismaPg({ ...databaseConfig(freshUrl), max: 2 }) });
  try {
    const adapter = PrismaAdapter(prisma);
    const user = await adapter.createUser({ email: `fresh-${process.pid}@example.test`, name: "fresh", emailVerified: null });
    const expires = new Date(Date.now() + 3_600_000);
    await adapter.createSession({ sessionToken: `tok-${process.pid}`, userId: user.id, expires });
    const found = await adapter.getSessionAndUser(`tok-${process.pid}`);
    assert.equal(found?.user.id, user.id);
    assert.ok(found.session.createdAt instanceof Date);
    await adapter.deleteSession(`tok-${process.pid}`);
  } finally {
    await prisma.$disconnect();
  }
});

test("housekeeping removes expired sessions and old payment links but keeps live ones and held discounts", { skip }, async () => {
  const { PrismaClient } = await import("@prisma/client");
  const { PrismaPg } = await import("@prisma/adapter-pg");
  const { databaseConfig } = await import("../src/lib/database-config.mjs");
  const { pruneExpired } = await import("../src/lib/housekeeping.js");
  const prisma = new PrismaClient({ adapter: new PrismaPg({ ...databaseConfig(freshUrl), max: 2 }) });
  const client = new pg.Client({ connectionString: freshUrl });
  await client.connect();
  try {
    const user = await prisma.user.create({ data: { email: `hk-${process.pid}@example.test` } });
    const day = 86_400_000;
    await prisma.session.createMany({
      data: [
        { sessionToken: `hk-old-${process.pid}`, userId: user.id, expires: new Date(Date.now() - day) },
        { sessionToken: `hk-live-${process.pid}`, userId: user.id, expires: new Date(Date.now() + day) },
      ],
    });
    const link = (id, expiresAt, extra = {}) => ({ id, url: "https://checkout.stripe.test", sessionId: `cs_${id}`, expiresAt, ...extra });
    await prisma.payLink.createMany({
      data: [
        link("hk_old", new Date(Date.now() - 31 * day)),
        link("hk_recent", new Date(Date.now() - 29 * day)),
        link("hk_held", new Date(Date.now() - 31 * day), { discountCodeId: "dc_held" }),
        link("hk_released", new Date(Date.now() - 31 * day), { discountCodeId: "dc_done", discountReleased: true }),
        // Role subscription checkouts: kept until their subscription is recorded, the checkout expired, or 400 days.
        link("hk_sub_waiting", new Date(Date.now() - 200 * day), { productId: "rsp_hk" }),
        link("hk_sub_recorded", new Date(Date.now() - 31 * day), { productId: "rsp_hk" }),
        link("hk_sub_expired", new Date(Date.now() - 31 * day), { productId: "rsp_hk", status: "EXPIRED" }),
        link("hk_sub_ancient", new Date(Date.now() - 401 * day), { productId: "rsp_hk" }),
        link("hk_xsub_lookalike", new Date(Date.now() - 31 * day), { productId: "rspx_hk" }),
      ],
    });
    const guild = await prisma.guild.create({ data: { id: `hk-guild-${process.pid}`, ownerId: user.id } });
    await prisma.roleSubscription.create({
      data: {
        guildId: guild.id,
        sellerId: user.id,
        stripeAccountId: "acct_hk",
        stripeSubscriptionId: `sub_hk_${process.pid}`,
        discordUserId: "123456789012345678",
        productName: "VIP",
        grantRoleId: "role_hk",
        interval: "month",
        amount: 5,
        currency: "EUR",
        status: "active",
        payLinkId: "hk_sub_recorded",
      },
    });
    await client.query(`INSERT INTO quicksystems.rate_limits (key, count, "resetAt") VALUES ('hk:old', 1, now() - interval '2 hours'), ('hk:live', 1, now() + interval '1 hour')`);

    await pruneExpired(prisma);

    const sessions = await prisma.session.findMany({ where: { userId: user.id }, select: { sessionToken: true } });
    assert.deepEqual(sessions.map((s) => s.sessionToken), [`hk-live-${process.pid}`]);
    const links = await prisma.payLink.findMany({ where: { id: { startsWith: "hk_" } }, select: { id: true }, orderBy: { id: "asc" } });
    assert.deepEqual(links.map((l) => l.id), ["hk_held", "hk_recent", "hk_sub_waiting"]);
    const limits = await client.query(`SELECT key FROM quicksystems.rate_limits WHERE key LIKE 'hk:%'`);
    assert.deepEqual(limits.rows.map((r) => r.key), ["hk:live"]);
  } finally {
    await client.end();
    await prisma.$disconnect();
  }
});

test("every table and column of the Prisma models exists after the migrations", { skip }, async () => {
  const diff = await new Promise((resolve) => {
    execFile(
      process.execPath,
      [fileURLToPath(new URL("../node_modules/prisma/build/index.js", import.meta.url)), "migrate", "diff", "--from-config-datasource", "--to-schema", "prisma/schema.prisma", "--script"],
      { cwd: ROOT, env: { PATH: process.env.PATH, DATABASE_URL: freshUrl, DATABASE_SSL: "disable", DOTENV_CONFIG_PATH: "/dev/null" }, maxBuffer: 8 << 20 },
      (error, stdout, stderr) => resolve({ code: error ? error.code ?? 1 : 0, stdout, stderr }),
    );
  });
  assert.equal(diff.code, 0, diff.stderr);
  const missing = diff.stdout.split("\n").filter((line) => /ADD COLUMN|CREATE TABLE|CREATE (UNIQUE )?INDEX|SET NOT NULL|^\s*ADD\s+"/.test(line));
  assert.deepEqual(missing, []);
});

test("a second run refuses while another run holds the lock", { skip }, async () => {
  const holder = new pg.Client({ connectionString: freshUrl });
  await holder.connect();
  try {
    await holder.query("SELECT pg_advisory_lock(hashtext('quicksystems.migrate'))");
    const blocked = await run([]);
    assert.notEqual(blocked.code, 0);
    assert.match(blocked.stderr, /another migration run holds the lock/);
    const status = await run(["--status"]);
    assert.equal(status.code, 0, status.stderr);
  } finally {
    await holder.end();
  }
  const after = await run([]);
  assert.equal(after.code, 0, after.stderr);
});

test("a failing migration leaves neither its changes nor a record behind", { skip }, async () => {
  const dir = await mkdtemp(join(tmpdir(), "qp-fresh-"));
  try {
    await cp(join(ROOT, "prisma", "migrations"), join(dir, "prisma", "migrations"), { recursive: true });
    await mkdir(join(dir, "prisma", "migrations", "29991231000000_broken"));
    await writeFile(
      join(dir, "prisma", "migrations", "29991231000000_broken", "migration.sql"),
      'CREATE TABLE "quicksystems"."fresh_probe" (id int);\nSELECT 1/0;\n',
    );
    const result = await run([], dir);
    assert.notEqual(result.code, 0);
    assert.match(result.stderr, /29991231000000_broken failed/);
    const client = new pg.Client({ connectionString: freshUrl });
    await client.connect();
    try {
      const recorded = await client.query(`SELECT 1 FROM quicksystems._prisma_migrations WHERE migration_name = '29991231000000_broken'`);
      assert.equal(recorded.rowCount, 0);
      const table = await client.query(`SELECT to_regclass('quicksystems.fresh_probe') AS t`);
      assert.equal(table.rows[0].t, null);
    } finally {
      await client.end();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
