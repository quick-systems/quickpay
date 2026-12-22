import "dotenv/config";
import { createHash, randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import pg from "pg";

import { databaseConfig } from "../src/lib/database-config.mjs";

const SCHEMA = "quicksystems";
const MIGRATIONS_DIR = join(process.cwd(), "prisma", "migrations");

const baseline = process.argv.includes("--baseline");
const statusOnly = process.argv.includes("--status");
const reapplyChanged = process.argv.includes("--reapply-changed");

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
    ...databaseConfig(process.env.DATABASE_URL),
    connectionTimeoutMillis: 15000,
  });
  await client.connect();

  try {
    await ensureMigrationsTable(client);

    if (!statusOnly) {
      const { rows: lock } = await client.query("SELECT pg_try_advisory_lock(hashtext($1)) AS locked", [`${SCHEMA}.migrate`]);
      if (!lock[0].locked) throw new Error("another migration run holds the lock; wait for it to finish and run again");
    }

    const { rows } = await client.query(
      `SELECT migration_name, checksum FROM "${SCHEMA}"."_prisma_migrations"
       WHERE rolled_back_at IS NULL ORDER BY started_at`
    );
    const applied = new Map(rows.map((row) => [row.migration_name, row.checksum]));
    const migrations = readMigrations();
    const changed = migrations.filter((migration) => applied.has(migration.name) && applied.get(migration.name) !== migration.checksum);
    const pending = migrations.filter((migration) => !applied.has(migration.name));
    const label = (migration) => {
      if (!applied.has(migration.name)) return "pending ";
      return applied.get(migration.name) === migration.checksum ? "applied " : "changed ";
    };

    if (statusOnly) {
      migrations.forEach((migration) => console.log(`${label(migration)} ${migration.name}`));
      if (changed.length) process.exitCode = 1;
      return;
    }

    if (changed.length && !reapplyChanged) {
      throw new Error(
        `these applied migrations were edited afterwards: ${changed.map((migration) => migration.name).join(", ")}. ` +
          "Ship the change as a new migration, or run again with --reapply-changed to re-run them (they must be idempotent)."
      );
    }

    if (pending.length === 0 && changed.length === 0) {
      console.log("no pending migrations");
      return;
    }

    for (const migration of migrations) {
      const edited = changed.includes(migration);
      if (!edited && applied.has(migration.name)) continue;
      if (baseline) console.log(`baseline ${migration.name} (recorded, not executed)`);
      else console.log(`${edited ? "re-applying edited" : "applying"} ${migration.name}`);
      await client.query("BEGIN");
      try {
        if (!baseline) {
          await client.query(`SET LOCAL search_path TO "${SCHEMA}", public`);
          await client.query(migration.sql);
        }
        if (edited) {
          await client.query(
            `UPDATE "${SCHEMA}"."_prisma_migrations" SET checksum = $1 WHERE migration_name = $2 AND rolled_back_at IS NULL`,
            [migration.checksum, migration.name]
          );
        } else {
          await client.query(
            `INSERT INTO "${SCHEMA}"."_prisma_migrations"
               (id, checksum, migration_name, finished_at, applied_steps_count)
             VALUES ($1, $2, $3, now(), 1)`,
            [randomUUID(), migration.checksum, migration.name]
          );
        }
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw new Error(`${migration.name} failed: ${error.message}`);
      }
    }

    console.log(`done: ${pending.length} new, ${changed.length} re-applied migration(s)`);
  } finally {
    // The lock is held by the session. Through a pooler the server session outlives this client, so it is released
    // here explicitly; otherwise the next run finds it taken until the pooler drops that connection.
    if (!statusOnly) await client.query("SELECT pg_advisory_unlock_all()").catch(() => {});
    await client.end();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
