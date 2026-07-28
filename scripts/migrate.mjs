/**
 * Applies prisma/migrations/<name>/migration.sql over the Supabase pooler.
 *
 * Prisma's own migrate commands need a direct connection with advisory locks and
 * session-level prepared statements, which Supavisor's transaction pooler does
 * not provide ("prepared statement s0 does not exist"). The migration files stay
 * the source of truth; this runner just applies them and records them in
 * _prisma_migrations exactly like Prisma would.
 *
 *   node scripts/migrate.mjs            apply every pending migration
 *   node scripts/migrate.mjs --baseline record pending ones as applied, run nothing
 *   node scripts/migrate.mjs --status   list applied and pending migrations
 */
import "dotenv/config";
import { createHash, randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import pg from "pg";

const SCHEMA = "quicksystems";
const MIGRATIONS_DIR = join(process.cwd(), "prisma", "migrations");

const baseline = process.argv.includes("--baseline");
const statusOnly = process.argv.includes("--status");

function readMigrations() {
  return readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
    .map((name) => {
      const sql = readFileSync(join(MIGRATIONS_DIR, name, "migration.sql"), "utf8");
      return { name, sql, checksum: createHash("sha256").update(sql).digest("hex") };
    });
}

async function ensureMigrationsTable(client) {
  await client.query(`CREATE SCHEMA IF NOT EXISTS "${SCHEMA}"`);
  await client.query(`
    CREATE TABLE IF NOT EXISTS "${SCHEMA}"."_prisma_migrations" (
      id                      varchar(36) PRIMARY KEY,
      checksum                varchar(64) NOT NULL,
      finished_at             timestamptz,
      migration_name          varchar(255) NOT NULL,
      logs                    text,
      rolled_back_at          timestamptz,
      started_at              timestamptz NOT NULL DEFAULT now(),
      applied_steps_count     integer NOT NULL DEFAULT 0
    )
  `);
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");

  const client = new pg.Client({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 15000,
  });
  await client.connect();

  try {
    await ensureMigrationsTable(client);

    const { rows } = await client.query(
      `SELECT migration_name FROM "${SCHEMA}"."_prisma_migrations" WHERE rolled_back_at IS NULL`
    );
    const applied = new Set(rows.map((row) => row.migration_name));
    const migrations = readMigrations();
    const pending = migrations.filter((migration) => !applied.has(migration.name));

    if (statusOnly) {
      migrations.forEach((migration) => {
        console.log(`${applied.has(migration.name) ? "applied " : "pending "} ${migration.name}`);
      });
      return;
    }

    if (pending.length === 0) {
      console.log("no pending migrations");
      return;
    }

    for (const migration of pending) {
      if (baseline) {
        console.log(`baseline ${migration.name} (recorded, not executed)`);
      } else {
        console.log(`applying ${migration.name}`);
        await client.query("BEGIN");
        try {
          await client.query(`SET LOCAL search_path TO "${SCHEMA}", public`);
          await client.query(migration.sql);
          await client.query("COMMIT");
        } catch (error) {
          await client.query("ROLLBACK");
          throw new Error(`${migration.name} failed: ${error.message}`);
        }
      }

      await client.query(
        `INSERT INTO "${SCHEMA}"."_prisma_migrations"
           (id, checksum, migration_name, finished_at, applied_steps_count)
         VALUES ($1, $2, $3, now(), 1)`,
        [randomUUID(), migration.checksum, migration.name]
      );
    }

    console.log(`done: ${pending.length} migration(s)`);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
