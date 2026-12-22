import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";

import pg from "pg";

import { loadModule, storedSecretModule, TEST_SECRET_ENV } from "./helpers.mjs";
import { isLocalDatabase } from "../src/lib/database-config.mjs";

// Runs in a database of its own, so sealing every plain row cannot race the other test files on the shared scratch database.
const url = process.env.QUICKPAY_TEST_DATABASE_URL;
const skip = !url ? "set QUICKPAY_TEST_DATABASE_URL to a local scratch database on a server where the user may create databases" : false;

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const NAME = `qp_seal_${process.pid}`;
const SCRIPT = "scripts/seal-stored-secrets.mjs";
let freshUrl;

const exec = (file, args, env) =>
  new Promise((resolve) => {
    execFile(process.execPath, ["--no-warnings", file, ...args], { cwd: ROOT, env: { PATH: process.env.PATH, ...env } }, (error, stdout, stderr) =>
      resolve({ code: error ? error.code ?? 1 : 0, stdout, stderr })
    );
  });

async function withClient(connectionString, fn) {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

const SECRETS = {
  web_a: `whsec_${"1a".repeat(24)}`,
  web_b: `whsec_${"2b".repeat(24)}`,
  web_c: `whsec_${"3c".repeat(24)}`,
  guild: "https://discord.com/api/webhooks/111111111111111111/guild-token-abcdefghijklmnop",
  tip: "https://discord.com/api/webhooks/222222222222222222/tip-token-abcdefghijklmnop",
};

before(async () => {
  if (skip) return;
  const parsed = new URL(url);
  assert.ok(isLocalDatabase(parsed), "QUICKPAY_TEST_DATABASE_URL must point at a local database");
  await withClient(url, async (client) => {
    await client.query(`DROP DATABASE IF EXISTS "${NAME}" WITH (FORCE)`);
    await client.query(`CREATE DATABASE "${NAME}"`);
  });
  parsed.pathname = `/${NAME}`;
  parsed.search = "";
  freshUrl = parsed.toString();
  const migrated = await exec("scripts/migrate.mjs", [], { DATABASE_URL: freshUrl, DATABASE_SSL: "disable", DOTENV_CONFIG_PATH: "/dev/null" });
  assert.equal(migrated.code, 0, migrated.stdout + migrated.stderr);

  await withClient(freshUrl, async (client) => {
    await client.query(`INSERT INTO quicksystems.users (id, email, "updatedAt") VALUES ('user_seal', 'seal@example.test', now())`);
    for (const id of ["web_a", "web_b", "web_c"]) {
      await client.query(`INSERT INTO quicksystems.websites (id, "ownerId", domain, "webhookSecret", "updatedAt") VALUES ($1, 'user_seal', $2, $3, now())`, [id, `https://${id}.example`, SECRETS[id]]);
    }
    await client.query(`INSERT INTO quicksystems.websites (id, "ownerId", domain, "updatedAt") VALUES ('web_none', 'user_seal', 'https://none.example', now())`);
    await client.query(`INSERT INTO quicksystems.guilds (id, name, "webhookUrl", "updatedAt") VALUES ('111', 'Guild', $1, now())`, [SECRETS.guild]);
    await client.query(`INSERT INTO quicksystems.tip_settings ("userId", "alertToken", "announceWebhookUrl", "updatedAt") VALUES ('user_seal', $1, $2, now())`, ["t".repeat(32), SECRETS.tip]);
  });
});

after(async () => {
  if (skip || !freshUrl) return;
  await withClient(url, (client) => client.query(`DROP DATABASE IF EXISTS "${NAME}" WITH (FORCE)`));
});

const values = (client) =>
  client.query(`
    SELECT 'websites' AS t, id, "webhookSecret" AS v FROM quicksystems.websites
    UNION ALL SELECT 'guilds', id, "webhookUrl" FROM quicksystems.guilds
    UNION ALL SELECT 'tip_settings', "userId", "announceWebhookUrl" FROM quicksystems.tip_settings
    ORDER BY 1, 2`).then((result) => result.rows);

test("the seal script's dry run only counts, its commit seals each plain row once in batches, and the app reads every row after", { skip }, async () => {
  const script = await import("../scripts/seal-stored-secrets.mjs");
  const box = await storedSecretModule();
  await withClient(freshUrl, async (client) => {
    const before = await values(client);
    assert.deepEqual((await script.keyCheck(client, TEST_SECRET_ENV)).used, {}, "nothing sealed yet");

    const dry = await script.sealStoredSecrets(client, { env: TEST_SECRET_ENV, batchSize: 2 });
    assert.deepEqual(dry.tables["websites.webhookSecret"], { plain: 3, previousKey: 0, sealed: 0, current: 0, changedMeanwhile: 0, failed: 0 });
    assert.equal(dry.tables["guilds.webhookUrl"].plain, 1);
    assert.equal(dry.tables["tip_settings.announceWebhookUrl"].plain, 1);
    assert.deepEqual(await values(client), before, "a dry run writes nothing");

    // A seller saves a new secret for web_b between the script's read and its write: the new value is kept.
    const racing = {
      query: async (text, params) => {
        if (/^UPDATE/.test(text) && params?.[1] === "web_b") {
          await client.query(`UPDATE quicksystems.websites SET "webhookSecret" = $1 WHERE id = 'web_b'`, [box.sealSecret("websiteWebhookSecret", "web_b", "whsec_new")]);
        }
        return client.query(text, params);
      },
    };
    const logs = [];
    const done = await script.sealStoredSecrets(racing, { commit: true, env: TEST_SECRET_ENV, batchSize: 2, log: (line) => logs.push(line) });
    assert.deepEqual(done.tables["websites.webhookSecret"], { plain: 3, previousKey: 0, sealed: 2, current: 0, changedMeanwhile: 1, failed: 0 });
    assert.equal(done.tables["guilds.webhookUrl"].sealed, 1);
    assert.equal(done.tables["tip_settings.announceWebhookUrl"].sealed, 1);
    assert.deepEqual(logs, []);

    const after = Object.fromEntries((await values(client)).map((row) => [row.id, row.v]));
    for (const [id, value] of Object.entries(after)) {
      if (value === null) continue;
      assert.match(value, /^sec1:[0-9a-f]{12}:/, id);
      for (const secret of Object.values(SECRETS)) assert.ok(!value.includes(secret));
    }
    assert.equal(after.web_none, null);
    assert.equal(box.openSecret("websiteWebhookSecret", "web_a", after.web_a), SECRETS.web_a);
    assert.equal(box.openSecret("websiteWebhookSecret", "web_b", after.web_b), "whsec_new");
    assert.equal(box.openSecret("websiteWebhookSecret", "web_c", after.web_c), SECRETS.web_c);
    assert.equal(box.openSecret("guildWebhookUrl", "111", after["111"]), SECRETS.guild);
    assert.equal(box.openSecret("tipAnnounceWebhookUrl", "user_seal", after.user_seal), SECRETS.tip);

    const again = await script.sealStoredSecrets(client, { commit: true, env: TEST_SECRET_ENV });
    assert.deepEqual(again.tables["websites.webhookSecret"], { plain: 0, previousKey: 0, sealed: 0, current: 3, changedMeanwhile: 0, failed: 0 }, "a second run changes nothing");
    assert.deepEqual((await script.keyCheck(client, TEST_SECRET_ENV)).unknown, []);
    assert.equal((await script.keyCheck(client, { STORED_SECRETS_KEY: crypto.randomBytes(32).toString("base64") })).unknown.length, 1);
  });
});

test("the seal script from the command line: dry run by default, a wrong key refused before any write, never a secret in its output", { skip }, async () => {
  await withClient(freshUrl, (client) =>
    client.query(`INSERT INTO quicksystems.websites (id, "ownerId", domain, "webhookSecret", "updatedAt") VALUES ('web_late', 'user_seal', 'https://late.example', $1, now())`, [`whsec_${"4d".repeat(24)}`])
  );
  const env = { DATABASE_URL: freshUrl, DATABASE_SSL: "disable", ...TEST_SECRET_ENV };

  assert.match((await exec(SCRIPT, [], { DATABASE_URL: freshUrl, NEXTAUTH_SECRET: TEST_SECRET_ENV.NEXTAUTH_SECRET })).stderr, /STORED_SECRETS_KEY must be set/);
  assert.match((await exec(SCRIPT, [], { ...TEST_SECRET_ENV })).stderr, /DATABASE_URL must be set explicitly/);
  assert.match((await exec(SCRIPT, ["--force"], env)).stderr, /unknown argument: --force/);
  assert.match((await exec(SCRIPT, ["--commit"], { ...env, DATABASE_URL: "postgresql://u:p@db.example.com:5432/postgres" })).stderr, /looks like a production database/);

  const dry = await exec(SCRIPT, [], env);
  assert.equal(dry.code, 0, dry.stderr);
  assert.match(dry.stdout, /"keyCheck":\{"current":"[0-9a-f]{12}","used":\{"[0-9a-f]{12}":5\},"unknown":\[\]\}/);
  assert.match(dry.stdout, /"websites\.webhookSecret":\{"plain":1,/);
  assert.match(dry.stdout, /dry run: nothing was written/);

  const wrongKey = await exec(SCRIPT, ["--commit"], { ...env, STORED_SECRETS_KEY: crypto.randomBytes(32).toString("base64") });
  assert.equal(wrongKey.code, 1);
  assert.match(wrongKey.stderr, /stored values name keys not given here/);
  const still = await withClient(freshUrl, (client) => client.query(`SELECT "webhookSecret" FROM quicksystems.websites WHERE id = 'web_late'`));
  assert.equal(still.rows[0].webhookSecret, `whsec_${"4d".repeat(24)}`);

  const commit = await exec(SCRIPT, ["--commit", "--batch-size", "1"], env);
  assert.equal(commit.code, 0, commit.stderr);
  assert.match(commit.stdout, /"websites\.webhookSecret":\{"plain":1,"previousKey":0,"sealed":1,"current":3/);
  const sealed = await withClient(freshUrl, (client) => client.query(`SELECT "webhookSecret" FROM quicksystems.websites WHERE id = 'web_late'`));
  assert.equal((await storedSecretModule()).openSecret("websiteWebhookSecret", "web_late", sealed.rows[0].webhookSecret), `whsec_${"4d".repeat(24)}`);

  for (const output of [dry, wrongKey, commit]) {
    const text = output.stdout + output.stderr;
    for (const secret of [...Object.values(SECRETS), `whsec_${"4d".repeat(24)}`, "whsec_new", TEST_SECRET_ENV.STORED_SECRETS_KEY]) assert.ok(!text.includes(secret));
    assert.ok(!text.includes("sec1:"));
  }

  // Rotation: a new key, the old one as previous; every value is re-sealed under the new key and still opens.
  const newKey = crypto.randomBytes(32).toString("base64");
  const rotateEnv = { ...env, STORED_SECRETS_KEY: newKey, STORED_SECRETS_KEY_PREVIOUS: TEST_SECRET_ENV.STORED_SECRETS_KEY };
  const rotate = await exec(SCRIPT, ["--commit"], rotateEnv);
  assert.equal(rotate.code, 0, rotate.stderr);
  assert.match(rotate.stdout, /"websites\.webhookSecret":\{"plain":0,"previousKey":4,"sealed":4,"current":0/);
  const box = await storedSecretModule({ STORED_SECRETS_KEY: newKey });
  const late = await withClient(freshUrl, (client) => client.query(`SELECT "webhookSecret" FROM quicksystems.websites WHERE id = 'web_late'`));
  assert.equal(box.openSecret("websiteWebhookSecret", "web_late", late.rows[0].webhookSecret), `whsec_${"4d".repeat(24)}`);
  const text = rotate.stdout + rotate.stderr;
  assert.ok(!text.includes(newKey) && !text.includes(TEST_SECRET_ENV.STORED_SECRETS_KEY) && !text.includes("whsec_"));
});

test("admin sessions live in rate_limits on Postgres: created, extended, ended, and kept by the shared prune while live", { skip }, async () => {
  const { PrismaClient } = await import("@prisma/client");
  const { PrismaPg } = await import("@prisma/adapter-pg");
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: freshUrl, max: 2 }) });
  try {
    const jar = new Map();
    const mod = await loadModule("src/lib/admin-auth.js", {
      crypto: { default: crypto },
      "@/lib/prisma": { prisma },
      "next/headers": { cookies: async () => ({ get: (name) => (jar.has(name) ? { value: jar.get(name) } : undefined) }) },
    }, { process: { env: { ADMIN_PASSWORD: "owner-password", ADMIN_SESSION_SECRET: "cookie-key" } }, Buffer, console });
    // A row quickshop wrote under its own key is never touched.
    await prisma.$executeRaw`INSERT INTO quicksystems.rate_limits (key, count, "resetAt") VALUES ('stripe-scan-miss:user_x', 1, now() + interval '30 days')`;

    const first = await mod.sessionCookie();
    const second = await mod.sessionCookie();
    jar.set("qp_admin", first.value);
    assert.equal(await mod.isAdmin(), true);
    const [row] = await prisma.$queryRaw`SELECT key, "resetAt" FROM quicksystems.rate_limits WHERE key LIKE 'qp-admin-session:%' ORDER BY "resetAt" DESC LIMIT 1`;
    assert.ok(row.resetAt.getTime() > Date.now() + mod.IDLE_MS - 60_000);

    // quickshop and quickpay prune the shared table the same way: only rows an hour past their deadline go.
    await prisma.$executeRaw`DELETE FROM "quicksystems"."rate_limits" WHERE "resetAt" < now() - interval '1 hour'`;
    assert.equal(await mod.isAdmin(), true);

    await prisma.$executeRaw`UPDATE quicksystems.rate_limits SET "resetAt" = now() - interval '1 second' WHERE key LIKE 'qp-admin-session:%'`;
    assert.equal(await mod.isAdmin(), false, "idle too long");
    await prisma.$executeRaw`UPDATE quicksystems.rate_limits SET "resetAt" = now() + interval '5 minutes' WHERE key LIKE 'qp-admin-session:%'`;
    assert.equal(await mod.isAdmin(), true);

    assert.match(await mod.endSession(first.value), /^[0-9a-f]{12}$/);
    assert.equal(await mod.isAdmin(), false, "logged out");
    jar.set("qp_admin", second.value);
    assert.equal(await mod.isAdmin(), true);
    assert.equal(await mod.endAllSessions(), 1);
    assert.equal(await mod.isAdmin(), false, "ended with all the others");
    const kept = await prisma.$queryRaw`SELECT count(*)::int AS n FROM quicksystems.rate_limits WHERE key = 'stripe-scan-miss:user_x'`;
    assert.equal(kept[0].n, 1);
  } finally {
    await prisma.$disconnect();
  }
});
