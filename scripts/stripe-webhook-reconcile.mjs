import pg from "pg";
import Stripe from "stripe";

import { databaseConfig } from "../src/lib/database-config.mjs";
import { formatReport, parseArgs, readEnv, readOnlyStripe, reconcile, redact } from "./webhook-reconcile.mjs";

async function main() {
  const { since, until } = parseArgs(process.argv.slice(2));
  const env = readEnv(process.env);

  const stripe = new Stripe(env.stripeKey, { maxNetworkRetries: 3, timeout: 30000 });
  const client = new pg.Client({
    ...databaseConfig(env.databaseUrl),
    connectionTimeoutMillis: 15000,
    application_name: "stripe-webhook-reconcile",
  });
  await client.connect();
  try {
    const report = await reconcile({
      api: readOnlyStripe(stripe),
      client,
      since,
      until,
      applicationId: env.applicationId,
      mode: env.mode,
      restricted: env.restricted,
      log: (line) => console.error(line),
    });
    console.log(redact(formatReport(report), [env.stripeKey, env.databaseUrl]));
    if (report.warnings.length) process.exitCode = 1;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(redact(error?.message || error, [process.env.STRIPE_SECRET_KEY, process.env.DATABASE_URL]));
  process.exit(1);
});
