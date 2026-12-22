// Seals the secrets quickpay wrote in plain text before it sealed them on every write: websites."webhookSecret",
// guilds."webhookUrl" and tip_settings."announceWebhookUrl" (see src/lib/stored-secret.js), and re-seals under the
// current key every value sealed under a previous one (key rotation). The app reads every form, so this can run at
// any time after the sealing code is deployed with STORED_SECRETS_KEY set, and again: done rows are skipped.
//
//   DATABASE_URL=... STORED_SECRETS_KEY=... node scripts/seal-stored-secrets.mjs             dry run, writes nothing
//   DATABASE_URL=... STORED_SECRETS_KEY=... node scripts/seal-stored-secrets.mjs --commit    seals the rows
//
// For a rotation also pass the old key(s) in STORED_SECRETS_KEY_PREVIOUS, exactly as the app has them. The keys must
// be the production values: --commit refuses to run while any stored value names a key that is not given here.
// It never prints a secret or a key, only counts, key ids and row ids. This script does not read .env files.
import { pathToFileURL } from "node:url";

import pg from "pg";

import { databaseConfig, isLocalDatabase } from "../src/lib/database-config.mjs";
import { STORED_SECRETS, keyRing, openSealed, sealSecret, sealedKeyId, storedSecretsReady } from "../src/lib/stored-secret.js";

const SCHEMA = "quicksystems";
const KNOWN = new Set(["--commit", "--yes-production"]);

export function parseArgs(argv) {
  const options = { commit: false, yesProduction: false, batchSize: 200 };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--batch-size") {
      const size = Number(argv[(i += 1)]);
      if (!Number.isInteger(size) || size < 1 || size > 5000) throw new Error("--batch-size takes a whole number from 1 to 5000");
      options.batchSize = size;
    } else if (!KNOWN.has(arg)) {
      throw new Error(`unknown argument: ${arg}`);
    } else if (arg === "--commit") options.commit = true;
    else options.yesProduction = true;
  }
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

const ident = (name) => `"${name}"`;

/** How many stored values name each key id, and which of those ids the keys given here cannot open. */
export async function keyCheck(client, env = process.env) {
  const ring = keyRing(env);
  const used = {};
  for (const spec of Object.values(STORED_SECRETS)) {
    const { rows } = await client.query(
      `SELECT split_part(substr(${ident(spec.column)}, 6), ':', 1) AS "kid", count(*)::int AS "n"
       FROM "${SCHEMA}".${ident(spec.table)} WHERE ${ident(spec.column)} LIKE 'sec1:%' GROUP BY 1`
    );
    for (const row of rows) used[row.kid] = (used[row.kid] ?? 0) + row.n;
  }
  return { current: ring.currentId, used, unknown: Object.keys(used).filter((kid) => !ring.keys.has(kid)) };
}

/**
 * Walks every value that is plain or sealed under a key other than the current one, in batches (by row id), and with
 * commit replaces each with its form sealed under the current key. Each write only lands when the row still holds the
 * value that was read, so a seller saving a new value at the same moment is never overwritten. Every sealed value is
 * opened again before it is written.
 */
export async function sealStoredSecrets(client, { commit = false, batchSize = 200, env = process.env, log = () => {} } = {}) {
  const { currentId } = keyRing(env);
  if (!currentId) throw new Error("STORED_SECRETS_KEY must be set to the app's value");
  const summary = { commit, key: currentId, tables: {} };
  for (const [kind, spec] of Object.entries(STORED_SECRETS)) {
    const counts = { plain: 0, previousKey: 0, sealed: 0, current: 0, changedMeanwhile: 0, failed: 0 };
    summary.tables[`${spec.table}.${spec.column}`] = counts;
    counts.current = Number(
      (await client.query(`SELECT count(*)::int AS "n" FROM "${SCHEMA}".${ident(spec.table)} WHERE ${ident(spec.column)} LIKE $1`, [`sec1:${currentId}:%`])).rows[0].n
    );
    let after = "";
    for (;;) {
      const { rows } = await client.query(
        `SELECT ${ident(spec.key)} AS "id", ${ident(spec.column)} AS "value" FROM "${SCHEMA}".${ident(spec.table)}
         WHERE ${ident(spec.column)} IS NOT NULL AND ${ident(spec.column)} <> '' AND ${ident(spec.column)} NOT LIKE $3
           AND ${ident(spec.key)} > $1
         ORDER BY ${ident(spec.key)} LIMIT $2`,
        [after, batchSize, `sec1:${currentId}:%`]
      );
      if (!rows.length) break;
      after = rows[rows.length - 1].id;
      for (const row of rows) {
        const previous = sealedKeyId(row.value);
        if (previous) counts.previousKey += 1;
        else counts.plain += 1;
        if (!commit) continue;
        let sealed;
        try {
          const plain = previous ? openSealed(kind, row.id, row.value, env) : row.value;
          sealed = sealSecret(kind, row.id, plain, env);
          if (sealedKeyId(sealed) !== currentId || openSealed(kind, row.id, sealed, env) !== plain) throw new Error("round trip failed");
        } catch (error) {
          counts.failed += 1;
          log(`${spec.table} ${row.id}: not sealed (${error?.message || "error"})`);
          continue;
        }
        const result = await client.query(
          `UPDATE "${SCHEMA}".${ident(spec.table)} SET ${ident(spec.column)} = $1 WHERE ${ident(spec.key)} = $2 AND ${ident(spec.column)} = $3`,
          [sealed, row.id, row.value]
        );
        if (result.rowCount) counts.sealed += 1;
        else counts.changedMeanwhile += 1;
      }
    }
  }
  return summary;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL must be set explicitly; this script does not read .env files");
  if (!storedSecretsReady(process.env)) throw new Error("STORED_SECRETS_KEY must be set to the app's value (32 bytes, base64)");
  if (options.commit && productionLooking(connectionString, process.env) && !options.yesProduction) {
    throw new Error("DATABASE_URL looks like a production database; run again with --yes-production if that is intended");
  }
  const client = new pg.Client({ ...databaseConfig(connectionString), connectionTimeoutMillis: 15000 });
  await client.connect();
  try {
    const check = await keyCheck(client);
    console.log(JSON.stringify({ keyCheck: check }));
    if (options.commit && check.unknown.length) {
      throw new Error(`stored values name keys not given here (${check.unknown.join(", ")}): pass them in STORED_SECRETS_KEY_PREVIOUS`);
    }
    const summary = await sealStoredSecrets(client, { commit: options.commit, batchSize: options.batchSize, log: console.log });
    console.log(JSON.stringify(summary));
    if (!options.commit) console.log("dry run: nothing was written, run again with --commit");
    if (Object.values(summary.tables).some((counts) => counts.failed)) process.exitCode = 1;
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
