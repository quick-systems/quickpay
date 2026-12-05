import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";

import pg from "pg";

import { databaseConfig, isLocalDatabase } from "../src/lib/database-config.mjs";

export const ROLES = ["themes_admin"];
const DISCORD_ID = /^\d{5,25}$/;

export const USAGE =
  "usage: DATABASE_URL=... node scripts/grant-admin-role.mjs <discord-user-id> [--role themes_admin] [--revoke] [--commit] [--yes-production]";

export function parseArgs(argv) {
  const options = { discordId: null, role: "themes_admin", revoke: false, commit: false, yesProduction: false };
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === "--commit") options.commit = true;
    else if (arg === "--revoke") options.revoke = true;
    else if (arg === "--yes-production") options.yesProduction = true;
    else if (arg === "--role") options.role = argv[++index];
    else if (arg.startsWith("--role=")) options.role = arg.slice("--role=".length);
    else if (!arg.startsWith("--") && options.discordId === null) options.discordId = arg;
    else throw new Error(`unknown argument: ${arg}`);
  }
  if (!options.discordId || !DISCORD_ID.test(options.discordId)) throw new Error(`a Discord user id (digits only) is required\n${USAGE}`);
  if (!ROLES.includes(options.role)) throw new Error(`unknown role ${options.role}; allowed: ${ROLES.join(", ")}`);
  return options;
}

export function productionLooking(connectionString, env = {}) {
  let url;
  try {
    url = new URL(connectionString);
  } catch {
    return true;
  }
  if (!isLocalDatabase(url, env)) return true;
  return /prod/i.test(`${url.hostname} ${url.pathname}`);
}

export async function planChange(client, { discordId, role, revoke }) {
  const users = (
    await client.query(
      `SELECT u."id", u."name", u."discordUsername", u."deletedAt"
       FROM "quicksystems"."accounts" a
       JOIN "quicksystems"."users" u ON u."id" = a."userId"
       WHERE a."provider" = 'discord' AND a."providerAccountId" = $1`,
      [discordId]
    )
  ).rows;
  if (!users.length) throw new Error(`no account is linked to Discord id ${discordId}; the person must sign in with Discord once first`);
  const user = users[0];
  if (user.deletedAt) throw new Error(`the account linked to Discord id ${discordId} is deleted`);
  const existing = (
    await client.query(`SELECT 1 FROM "quicksystems"."admin_roles" WHERE "userId" = $1 AND "role" = $2`, [user.id, role])
  ).rows.length > 0;
  const change = revoke ? (existing ? "revoke" : "none") : existing ? "none" : "grant";
  return { userId: user.id, name: user.discordUsername || user.name || null, role, discordId, hasRole: existing, change };
}

export async function applyChange(client, plan) {
  if (plan.change === "none") return false;
  await client.query("BEGIN");
  try {
    if (plan.change === "grant") {
      await client.query(
        `INSERT INTO "quicksystems"."admin_roles" ("userId", "role", "grantedBy") VALUES ($1, $2, NULL) ON CONFLICT ("userId", "role") DO NOTHING`,
        [plan.userId, plan.role]
      );
    } else {
      await client.query(`DELETE FROM "quicksystems"."admin_roles" WHERE "userId" = $1 AND "role" = $2`, [plan.userId, plan.role]);
    }
    await client.query(
      `INSERT INTO "quicksystems"."admin_audit_log" ("id", "actorId", "app", "action", "targetType", "targetId", "detail")
       VALUES ($1, NULL, 'quickpay', $2, 'user', $3, $4::jsonb)`,
      [
        `aud_${randomUUID().replace(/-/g, "")}`,
        plan.change === "grant" ? "role_granted" : "role_revoked",
        plan.userId,
        JSON.stringify({ role: plan.role, discordId: plan.discordId, via: "scripts/grant-admin-role.mjs" }),
      ]
    );
    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL must be set explicitly; this script does not read .env files");
  if (productionLooking(connectionString, process.env) && !options.yesProduction) {
    throw new Error("DATABASE_URL looks like a production database; run again with --yes-production if that is intended");
  }
  const client = new pg.Client({ ...databaseConfig(connectionString), connectionTimeoutMillis: 15000 });
  await client.connect();
  try {
    const plan = await planChange(client, options);
    console.log(JSON.stringify(plan));
    if (!options.commit) {
      console.log("dry run: nothing was written, run again with --commit");
      return;
    }
    const changed = await applyChange(client, plan);
    console.log(changed ? `${plan.change} done` : "nothing to change");
  } finally {
    await client.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
