import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, test } from "node:test";

import pg from "pg";

import { isLocalDatabase } from "../src/lib/database-config.mjs";

const url = process.env.QP_TEST_DATABASE_URL;
const skip = !url ? "set QP_TEST_DATABASE_URL to a local scratch database with every quickpay migration applied" : false;
const tag = randomBytes(5).toString("hex");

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

const CIPHERTEXT = `cipher${tag}SECRET`;
const IV = `iv${tag}SECRET`;
const AUTH_TAG = `tag${tag}SECRET`;

let pool;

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

async function user(q, id) {
  await q(`INSERT INTO quicksystems.users (id, email, "updatedAt") VALUES ($1, $2, now())`, [id, `${id}@example.test`]);
}

async function exportOf(q, id) {
  const [{ data }] = await q(`SELECT quicksystems.account_data_export($1) AS data`, [id]);
  return data;
}

before(() => {
  if (skip) return;
  assert.ok(isLocalDatabase(new URL(url)), "QP_TEST_DATABASE_URL must point at a local database");
  pool = new pg.Pool({ connectionString: url, max: 2 });
});

after(async () => {
  await pool?.end();
});

test("the export migration is applied and keeps every earlier key", { skip }, async () => {
  const applied = (await pool.query(`SELECT 1 FROM quicksystems._prisma_migrations WHERE migration_name = '20261201600000_export_themes' AND finished_at IS NOT NULL`)).rowCount;
  assert.equal(applied, 1);
  await rolledBack(async (q) => {
    const id = `user_t${tag}k`;
    await user(q, id);
    const data = await exportOf(q, id);
    assert.deepEqual(Object.keys(data).sort(), [...EXPORT_KEYS].sort());
    assert.deepEqual(data.themeDrafts, []);
    assert.deepEqual(data.themeSubmissions, []);
    assert.equal(data.githubConnection, null);
  });
});

test("the export holds the shop motd, own theme drafts and submissions and the GitHub login without token material", { skip }, async () => {
  await rolledBack(async (q) => {
    const id = `user_t${tag}e`;
    const other = `user_t${tag}o`;
    await user(q, id);
    await user(q, other);
    const motd = { title: "Welcome", body: "Season 3 is live" };
    await q(`INSERT INTO quicksystems.shops (id, name, "ownerId", "updatedAt", motd) VALUES ($1, 'Craft', $2, now(), $3)`, [`shop_${tag}`, id, motd]);
    await q(`INSERT INTO quicksystems.theme_drafts (id, "ownerId", slug, name, data, "createdAt") VALUES ($1, $2, 'neon', 'Neon', '{"schemaVersion":2}', '2026-12-01T10:00:00Z'), ($3, $4, 'other', 'Other', '{}', now())`, [`tdr_${tag}a`, id, `tdr_${tag}b`, other]);
    await q(`INSERT INTO quicksystems.theme_submissions (id, "draftId", "ownerId", slug, version, status, validation, snapshot, "prNumber", "prUrl", "prState", branch, "createdAt") VALUES ($1, $2, $3, 'neon', '1.0.0', 'submitted', '{"ok":true}', '{"schemaVersion":2}', 7, 'https://github.com/quick-systems/quickshop-themes/pull/7', 'open', 'theme/neon-abc', '2026-12-01T11:00:00Z'), ($4, $5, $6, 'other', '1.0.0', 'submitted', '{}', '{}', null, null, null, null, now())`, [`tsub_${tag}a`, `tdr_${tag}a`, id, `tsub_${tag}b`, `tdr_${tag}b`, other]);
    await q(`INSERT INTO quicksystems.github_connections ("userId", "githubUserId", "githubLogin", "tokenCiphertext", "tokenIv", "tokenTag", "keyVersion", scopes, "revokedAt") VALUES ($1, '4242', 'neon-dev', $2, $3, $4, 1, 'public_repo', null), ($5, '4343', 'other-dev', $2, $3, $4, 1, 'public_repo', null)`, [id, CIPHERTEXT, IV, AUTH_TAG, other]);

    const data = await exportOf(q, id);
    assert.deepEqual(Object.keys(data).sort(), [...EXPORT_KEYS].sort());
    assert.equal(data.shops.length, 1);
    assert.deepEqual(data.shops[0].motd, motd);

    assert.deepEqual(data.themeDrafts.map((d) => [d.id, d.slug, d.name, d.status]), [[`tdr_${tag}a`, "neon", "Neon", "draft"]]);
    assert.deepEqual(Object.keys(data.themeDrafts[0]).sort(), ["baseThemeId", "createdAt", "data", "id", "name", "slug", "status", "updatedAt"]);
    assert.deepEqual(data.themeDrafts[0].data, { schemaVersion: 2 });

    assert.deepEqual(data.themeSubmissions.map((s) => [s.id, s.slug, s.prNumber, s.prState]), [[`tsub_${tag}a`, "neon", 7, "open"]]);
    assert.deepEqual(Object.keys(data.themeSubmissions[0]).sort(), [
      "branch", "createdAt", "draftId", "forkFullName", "headSha", "id", "lastError", "lastSyncAt", "prMergedAt", "prNumber",
      "prState", "prUrl", "publishMode", "publishedAt", "reviewNote", "reviewedAt", "slug", "snapshot", "status", "updatedAt", "validation", "version",
    ]);

    assert.deepEqual(Object.keys(data.githubConnection).sort(), ["createdAt", "login", "revokedAt", "scopes"]);
    assert.equal(data.githubConnection.login, "neon-dev");
    assert.equal(data.githubConnection.scopes, "public_repo");
    assert.equal(data.githubConnection.revokedAt, null);

    const text = JSON.stringify(data);
    for (const secret of [CIPHERTEXT, IV, AUTH_TAG]) assert.ok(!text.includes(secret), "token material leaked");
    assert.doesNotMatch(text, /tokenCiphertext|tokenIv|tokenTag|keyVersion|"token"/);
    assert.ok(!text.includes("other-dev") && !text.includes(`tdr_${tag}b`) && !text.includes(`tsub_${tag}b`));
  });
});

test("a revoked GitHub connection is exported with its revocation time", { skip }, async () => {
  await rolledBack(async (q) => {
    const id = `user_t${tag}r`;
    await user(q, id);
    await q(`INSERT INTO quicksystems.github_connections ("userId", "githubUserId", "githubLogin", "tokenCiphertext", "tokenIv", "tokenTag", "keyVersion", scopes, "revokedAt") VALUES ($1, '99', 'gone', $2, $3, $4, 1, 'public_repo', '2026-12-02 00:00:00')`, [id, CIPHERTEXT, IV, AUTH_TAG]);
    const data = await exportOf(q, id);
    assert.equal(data.githubConnection.login, "gone");
    assert.match(data.githubConnection.revokedAt, /^2026-12-02T00:00:00/);
    assert.ok(!JSON.stringify(data).includes(CIPHERTEXT));
  });
});

test("the export adds the review outcome, the submission event log, audit rows about the user and drops order claim tokens", { skip }, async () => {
  const applied = (await pool.query(`SELECT 1 FROM quicksystems._prisma_migrations WHERE migration_name = '20261201800000_export_completeness' AND finished_at IS NOT NULL`)).rowCount;
  assert.equal(applied, 1);
  await rolledBack(async (q) => {
    const id = `user_t${tag}x`;
    const admin = `user_t${tag}adm`;
    const other = `user_t${tag}y`;
    for (const who of [id, admin, other]) await user(q, who);
    await q(`INSERT INTO quicksystems.shops (id, name, "ownerId", "updatedAt") VALUES ($1, 'Craft', $2, now())`, [`shop_${tag}x`, id]);
    await q(`INSERT INTO quicksystems.orders (id, "shopId", "productName", price, "claimToken") VALUES ($1, $2, 'VIP', 5, $3)`, [`ord_${tag}x`, `shop_${tag}x`, `claim-${tag}-SECRET`]);
    await q(`INSERT INTO quicksystems.theme_submissions (id, "ownerId", slug, version, status, validation, snapshot, "reviewNote", "reviewedAt", "reviewedBy", "publishMode", "publishedAt") VALUES ($1, $2, 'neon', '1.0.0', 'rejected', '{}', '{}', 'Contrast too low', '2026-12-03T10:00:00Z', $3, null, null), ($4, $5, 'other', '1.0.0', 'submitted', '{}', '{}', null, null, null, null, null)`, [`tsub_${tag}x`, id, admin, `tsub_${tag}y`, other]);
    await q(`INSERT INTO quicksystems.theme_events (id, "submissionId", "actorId", "actorKind", action, detail) VALUES ($1, $2, $3, 'user', 'submitted', '{"slug":"neon"}'), ($4, $2, $5, 'admin', 'rejected', '{"reason":"Contrast too low","adminSource":"role"}'), ($6, null, $3, 'user', 'github_connected', '{}'), ($7, $8, $9, 'user', 'submitted', '{}')`, [`tev_${tag}1`, `tsub_${tag}x`, id, `tev_${tag}2`, admin, `tev_${tag}3`, `tev_${tag}4`, `tsub_${tag}y`, other]);
    await q(`INSERT INTO quicksystems.admin_audit_log (id, "actorId", app, action, "targetType", "targetId", detail) VALUES ($1, null, 'quickpay', 'role_granted', 'user', $2, '{"role":"themes_admin"}'), ($3, $4, 'quickpay', 'role_granted', 'user', $5, '{}')`, [`aud_${tag}1`, id, `aud_${tag}2`, admin, other]);

    const data = await exportOf(q, id);
    assert.deepEqual(Object.keys(data).sort(), [...EXPORT_KEYS].sort());
    const [submission] = data.themeSubmissions;
    assert.equal(submission.reviewNote, "Contrast too low");
    assert.match(submission.reviewedAt, /^2026-12-03T10:00:00/);
    assert.equal(submission.publishMode, null);
    assert.equal(submission.publishedAt, null);
    assert.ok(!("reviewedBy" in submission));

    assert.deepEqual(data.themeEvents.map((event) => [event.action, event.actor]).sort(), [["github_connected", "you"], ["rejected", "admin"], ["submitted", "you"]]);
    const rejected = data.themeEvents.find((event) => event.action === "rejected");
    assert.deepEqual(rejected.detail, { reason: "Contrast too low" });
    assert.deepEqual(data.adminAuditAboutYou.map((row) => [row.action, row.targetType]), [["role_granted", "user"]]);
    assert.ok(!("actorId" in data.adminAuditAboutYou[0]));

    assert.equal(data.shops[0].orders.length, 1);
    assert.ok(!("claimToken" in data.shops[0].orders[0]));
    const text = JSON.stringify(data);
    assert.ok(!text.includes(`claim-${tag}-SECRET`));
    assert.ok(!text.includes(admin) && !text.includes(other) && !text.includes(`tsub_${tag}y`));
  });
});

test("admin_audit_log is append only", { skip }, async () => {
  await rolledBack(async (q) => {
    await q(`INSERT INTO quicksystems.admin_audit_log (id, app, action, "targetType") VALUES ($1, 'quickpay', 'probe', 'user')`, [`aud_${tag}p`]);
    await assert.rejects(q(`UPDATE quicksystems.admin_audit_log SET action = 'x' WHERE id = $1`, [`aud_${tag}p`]), /append only/);
  });
  await rolledBack(async (q) => {
    await q(`INSERT INTO quicksystems.admin_audit_log (id, app, action, "targetType") VALUES ($1, 'quickpay', 'probe', 'user')`, [`aud_${tag}q`]);
    await assert.rejects(q(`DELETE FROM quicksystems.admin_audit_log WHERE id = $1`, [`aud_${tag}q`]), /append only/);
  });
  await rolledBack(async (q) => {
    await assert.rejects(q(`TRUNCATE quicksystems.admin_audit_log`), /append only/);
  });
});
