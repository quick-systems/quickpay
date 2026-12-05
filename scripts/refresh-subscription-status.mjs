import "dotenv/config";
import pg from "pg";
import Stripe from "stripe";

import { databaseConfig } from "../src/lib/database-config.mjs";
import { fillMissingStatuses } from "./subscription-status.mjs";

const COMMIT = process.argv.includes("--commit");

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
  if (!process.env.STRIPE_SECRET_KEY) throw new Error("STRIPE_SECRET_KEY is not set");

  const client = new pg.Client({ ...databaseConfig(process.env.DATABASE_URL), connectionTimeoutMillis: 15000 });
  await client.connect();
  try {
    const summary = await fillMissingStatuses(client, new Stripe(process.env.STRIPE_SECRET_KEY), { commit: COMMIT });
    console.log(JSON.stringify(summary));
    if (!COMMIT) console.log("dry run: nothing was written, run again with --commit");
    if (summary.failed) process.exitCode = 1;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
