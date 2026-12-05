import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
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
const MIGRATION = "20261206120000_shop_theme_palette";
const NAME = `qp_palette_${process.pid}`;

let freshUrl;
let original = [];

const run = (cwd) =>
  new Promise((resolve) => {
    execFile(process.execPath, [SCRIPT], {
      cwd,
      env: { PATH: process.env.PATH, DATABASE_URL: freshUrl, DATABASE_SSL: "disable", DOTENV_CONFIG_PATH: "/dev/null" },
    }, (error, stdout, stderr) => resolve({ code: error ? error.code ?? 1 : 0, stdout, stderr }));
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

const SNAPSHOT = `SELECT id, to_jsonb(s) - 'themePalette' AS row FROM quicksystems.shops s ORDER BY id`;

before(async () => {
  if (skip) return;
  const parsed = new URL(url);
  assert.ok(isLocalDatabase(parsed), "QUICKPAY_TEST_DATABASE_URL must point at a local database");
  await withClient(url, async (client) => {
    await client.query(`DROP DATABASE IF EXISTS "${NAME}"`);
    await client.query(`CREATE DATABASE "${NAME}"`);
  });
  parsed.pathname = `/${NAME}`;
  parsed.search = "";
  freshUrl = parsed.toString();

  const dir = await mkdtemp(join(tmpdir(), "qp-palette-"));
  try {
    await cp(join(ROOT, "prisma", "migrations"), join(dir, "prisma", "migrations"), {
      recursive: true,
      filter: (source) => !source.includes(MIGRATION),
    });
    const earlier = await run(dir);
    assert.equal(earlier.code, 0, earlier.stdout + earlier.stderr);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }

  await withClient(freshUrl, async (client) => {
    await client.query(`INSERT INTO quicksystems.users (id, email, "updatedAt") VALUES ('user_palette', 'palette@example.test', now())`);
    await client.query(`INSERT INTO quicksystems.shops (id, "ownerId", name, theme, "updatedAt") VALUES ('shop_a', 'user_palette', 'A', 'midnight', now()), ('shop_b', 'user_palette', 'B', 'midnight', now()), ('shop_c', 'user_palette', 'C', NULL, now())`);
    original = (await client.query(SNAPSHOT)).rows;
  });

  const applied = await run(ROOT);
  assert.equal(applied.code, 0, applied.stdout + applied.stderr);
  assert.match(applied.stdout, new RegExp(`applying ${MIGRATION}`));
});

after(async () => {
  if (skip || !freshUrl) return;
  await withClient(url, (client) => client.query(`DROP DATABASE IF EXISTS "${NAME}" WITH (FORCE)`));
});

test("the palette column is added as a nullable text column and existing shops keep every value", { skip }, async () => {
  await withClient(freshUrl, async (client) => {
    const column = await client.query(
      `SELECT data_type, is_nullable, column_default FROM information_schema.columns WHERE table_schema = 'quicksystems' AND table_name = 'shops' AND column_name = 'themePalette'`,
    );
    assert.equal(column.rowCount, 1);
    assert.equal(column.rows[0].data_type, "text");
    assert.equal(column.rows[0].is_nullable, "YES");
    assert.equal(column.rows[0].column_default, null);
    assert.deepEqual((await client.query(SNAPSHOT)).rows, original);
    const palettes = await client.query(`SELECT count(*)::int AS n FROM quicksystems.shops WHERE "themePalette" IS NOT NULL`);
    assert.equal(palettes.rows[0].n, 0);
  });
});

test("the migration is safe to run again and each shop keeps its own palette", { skip }, async () => {
  const sql = await readFile(join(ROOT, "prisma", "migrations", MIGRATION, "migration.sql"), "utf8");
  await withClient(freshUrl, async (client) => {
    await client.query(`UPDATE quicksystems.shops SET "themePalette" = 'dawn' WHERE id = 'shop_a'`);
    await client.query("BEGIN");
    await client.query(`SET LOCAL search_path TO "quicksystems", public`);
    await client.query(sql);
    await client.query("COMMIT");
    const { rows } = await client.query(`SELECT id, theme, "themePalette" FROM quicksystems.shops ORDER BY id`);
    assert.deepEqual(rows.map((row) => [row.id, row.theme, row.themePalette]), [
      ["shop_a", "midnight", "dawn"],
      ["shop_b", "midnight", null],
      ["shop_c", null, null],
    ]);
    const exported = await client.query(`SELECT quicksystems.account_data_export('user_palette') AS data`);
    const shop = exported.rows[0].data.shops.find((item) => item.id === "shop_a");
    assert.equal(shop.themePalette, "dawn");
  });
});
