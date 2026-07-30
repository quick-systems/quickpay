/**
 * Imports the quickpay half of the legacy PHP database.
 *
 * Usage:
 *   node scripts/import-legacy.mjs ../m22111_quickpay.sql            # dry run
 *   node scripts/import-legacy.mjs ../m22111_quickpay.sql --commit   # write
 *
 * The dump holds both apps' data in one MySQL database. This takes only what
 * quickpay owns - users, guilds, websites - and leaves the quickshop tables
 * (shops, products, orders, vouchers, codes, credentials, withdraws, themes)
 * for that app's own importer. `users` is shared: both apps read the same
 * `quicksystems.users` table, so it is imported here once.
 *
 * Two things are deliberately NOT imported.
 *
 * **Stripe secret keys.** `websites.stripe_api_key` and `stripe_data.api_secret`
 * are sellers' live Stripe secret keys, stored in plaintext by the old site.
 * The rewrite exists partly to stop doing that: quickpay now uses Connect and
 * holds an account id, never a key. Importing them would recreate the exact
 * vulnerability the rewrite removed, and they are useless to the new code path
 * anyway. Sellers re-onboard through Connect once.
 *
 * **Checkout buttons.** `websites.checkout_buttons` maps to Stripe product ids
 * whose name and price lived in the seller's own Stripe account, not in this
 * dump. A CheckoutButton needs a price, and inventing one would be inventing a
 * charge. They are reported at the end so the seller can recreate them.
 *
 * Everything is idempotent: matched on email for users and on primary key for
 * guilds and websites, so a second run changes nothing.
 */
import { readFileSync } from "fs";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import "dotenv/config";

const file = process.argv[2];
const COMMIT = process.argv.includes("--commit");

if (!file) {
  console.error("usage: node scripts/import-legacy.mjs <dump.sql> [--commit]");
  process.exit(1);
}

const sql = readFileSync(file, "utf8");

/* ------------------------------------------------------------ SQL parsing */

/** Splits a VALUES blob into row tuples, respecting quotes and escapes. */
function splitTuples(blob) {
  const rows = [];
  let depth = 0;
  let cur = [];
  let quote = null;
  let esc = false;

  for (const ch of blob) {
    if (esc) {
      cur.push(ch);
      esc = false;
      continue;
    }
    if (ch === "\\") {
      cur.push(ch);
      esc = true;
      continue;
    }
    if (quote) {
      cur.push(ch);
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      cur.push(ch);
      continue;
    }
    if (ch === "(") {
      depth += 1;
      if (depth === 1) {
        cur = [];
        continue;
      }
    }
    if (ch === ")") {
      depth -= 1;
      if (depth === 0) {
        rows.push(cur.join(""));
        continue;
      }
    }
    if (depth) cur.push(ch);
  }
  return rows;
}

/** Splits one tuple into its column values, unescaping as it goes. */
function splitFields(row) {
  const out = [];
  let cur = [];
  let quote = null;
  let esc = false;

  for (const ch of row) {
    if (esc) {
      // MySQL escapes \" \' \\ and \n inside quoted strings.
      cur.push(ch === "n" ? "\n" : ch);
      esc = false;
      continue;
    }
    if (ch === "\\") {
      esc = true;
      continue;
    }
    if (quote) {
      if (ch === quote) quote = null;
      else cur.push(ch);
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      continue;
    }
    if (ch === ",") {
      out.push(cur.join("").trim());
      cur = [];
      continue;
    }
    cur.push(ch);
  }
  out.push(cur.join("").trim());
  return out;
}

function columns(table) {
  const create = new RegExp("CREATE TABLE `?" + table + "`?\\s*\\(([\\s\\S]*?)\\n\\)", "m").exec(sql);
  if (!create) return [];
  return [...create[1].matchAll(/^\s*`([^`]+)`\s+[a-z]/gm)].map((m) => m[1]);
}

/** Every row of a table, as objects keyed by column name. */
function rows(table) {
  const cols = columns(table);
  const out = [];
  const re = new RegExp("INSERT INTO `?" + table + "`?[^;]*?VALUES\\s*([\\s\\S]*?);", "g");

  for (const ins of sql.matchAll(re)) {
    for (const tuple of splitTuples(ins[1])) {
      const values = splitFields(tuple);
      const row = {};
      cols.forEach((c, i) => {
        const v = values[i];
        row[c] = v === "NULL" || v === undefined ? null : v;
      });
      out.push(row);
    }
  }
  return out;
}

const json = (value) => {
  if (!value) return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
};

/* ------------------------------------------------------------------ mapping */

/**
 * Legacy per-event flags to the keys notify.js checks.
 *
 * The old site had three events and the new one has four; `refund` did not
 * exist, so it is left unset and falls through to the app's own default rather
 * than being invented as on or off.
 */
function mapNotifications(legacy) {
  if (!legacy) return null;
  return {
    checkoutStarted: Boolean(legacy.on_payment_init),
    paymentSuccess: Boolean(legacy.on_payment_success),
    paymentFailed: Boolean(legacy.on_payment_failure),
  };
}

/** The new code stores a full origin; the old site stored a bare hostname. */
function toOrigin(domain) {
  if (!domain) return null;
  const trimmed = String(domain).trim();
  if (!trimmed) return null;
  try {
    return new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`).origin;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------- import */

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const log = [];
const note = (line) => {
  log.push(line);
  console.log(line);
};

async function importUsers() {
  const legacy = rows("users");
  note(`\n=== users (${legacy.length} in dump) ===`);
  let created = 0;
  let updated = 0;

  for (const u of legacy) {
    if (!u.email) continue;

    const existing = await prisma.user.findUnique({
      where: { email: u.email },
      select: { id: true, accountType: true, name: true },
    });

    const balance = Number(u.balance || 0);
    const sold = Number(u.products_sold || 0);

    if (existing) {
      // Never downgrade someone who has already upgraded in the new app, and
      // never overwrite a Connect account id. The dump is older than the row.
      note(`  update  ${u.email}  (keeps plan ${existing.accountType})`);
      updated += 1;
      if (COMMIT) {
        await prisma.user.update({
          where: { id: existing.id },
          data: {
            name: existing.name ?? u.name ?? null,
            balance,
            productsSold: sold,
          },
        });
      }
    } else {
      note(`  create  ${u.email}  ${u.name ?? ""} (balance ${balance}, sold ${sold})`);
      created += 1;
      if (COMMIT) {
        await prisma.user.create({
          data: {
            // The legacy id is kept so quickshop's rows, which reference these
            // users, line up when that side is imported.
            id: u.id,
            email: u.email,
            name: u.name || null,
            image: u.avatar || null,
            accountType: String(u.account_type).toUpperCase() === "PRO" ? "PRO" : "BASIC",
            balance,
            productsSold: sold,
            deleteToken: u.delete_token || null,
          },
        });
      }
    }
  }
  note(`  -> ${created} new, ${updated} existing`);
}

async function importGuilds() {
  const legacy = rows("guilds");
  const stripe = new Map(rows("stripe_data").map((s) => [s.guild_id, s]));
  note(`\n=== guilds (${legacy.length} in dump) ===`);

  for (const g of legacy) {
    if (!g.guild_id) continue;

    const conf = json(g.webhook_notifications);
    // One legacy row spells it "webhhok_url". Read both rather than losing it.
    const webhookUrl = conf?.webhook_url || conf?.webhhok_url || null;
    const sd = stripe.get(g.guild_id);

    const data = {
      name: g.guild_name || null,
      botAdded: g.is_bot_added === "1",
      subscribed: g.has_subscribed === "1",
      setupCompleted: sd?.setup_completed === "1",
      subscriptionId: sd?.subscription_id || null,
      notifyOnSale: Boolean(conf?.enabled),
      webhookUrl: webhookUrl && webhookUrl.startsWith("https://discord.com/api/webhooks/")
        ? webhookUrl
        : null,
      notifications: mapNotifications(conf?.notifications),
    };

    note(
      `  ${g.guild_id}  ${g.guild_name ?? "?"}  bot=${data.botAdded} sub=${data.subscribed}` +
        ` notify=${data.notifyOnSale}${data.webhookUrl ? " +webhook" : ""}`,
    );

    if (COMMIT) {
      // ownerId is deliberately left unset. The old schema had no owner column,
      // and guessing one would hand a server's revenue to the wrong account.
      // dash/guilds/added sets it the first time the real owner re-adds the bot.
      await prisma.guild.upsert({
        where: { id: g.guild_id },
        update: data,
        create: { id: g.guild_id, ...data },
      });
    }
  }
  note("  -> owners left unset; each is claimed when its owner re-adds the bot");
}

async function importWebsites() {
  const legacy = rows("websites");
  const byName = new Map();
  for (const u of rows("users")) if (u.name) byName.set(u.name, u.email);

  note(`\n=== websites (${legacy.length} in dump) ===`);
  const orphanedButtons = [];

  for (const w of legacy) {
    const origin = toOrigin(w.domain);
    if (!origin) {
      note(`  SKIP    id=${w.id} - domain "${w.domain}" is not parseable`);
      continue;
    }

    const email = byName.get(w.owner_name);
    const owner = email
      ? await prisma.user.findUnique({ where: { email }, select: { id: true } })
      : null;

    if (!owner) {
      note(`  SKIP    ${origin} - owner "${w.owner_name}" not found; import users first`);
      continue;
    }

    const buttons = json(w.checkout_buttons);
    if (buttons) {
      for (const [slot, b] of Object.entries(buttons)) {
        orphanedButtons.push({ origin, slot, product: b?.product ?? "?" });
      }
    }

    // Match on the NORMALISED domain, not the stored string. The live database
    // has this same site saved as a bare "kotelek.dev" from before the app
    // normalised on write, and `domain` is unique - looking up the origin
    // directly would miss it and create a second row for one website, splitting
    // its buttons and sales across two records.
    const all = await prisma.website.findMany({
      select: { id: true, domain: true, redirectUrl: true, subscriptionId: true },
    });
    const existing = all.find((row) => toOrigin(row.domain) === origin);

    const data = {
      ownerId: owner.id,
      domain: origin,
      // Only fill gaps. A value set in the new app is newer than the dump.
      redirectUrl: existing?.redirectUrl ?? w.redirect_url ?? null,
      subscribed: w.has_subscribed === "1",
      subscriptionId: existing?.subscriptionId ?? w.subscription_id ?? null,
    };

    if (existing) {
      const rename = existing.domain !== origin ? `  (normalising "${existing.domain}")` : "";
      note(`  update  ${origin}  owner=${email} sub=${data.subscribed}${rename}`);
      if (COMMIT) await prisma.website.update({ where: { id: existing.id }, data });
    } else {
      note(`  create  ${origin}  owner=${email} sub=${data.subscribed}`);
      if (COMMIT) await prisma.website.create({ data });
    }
  }

  if (orphanedButtons.length) {
    note(`\n  ${orphanedButtons.length} checkout button(s) NOT imported:`);
    for (const b of orphanedButtons) {
      note(`    ${b.origin} slot ${b.slot} -> Stripe product ${b.product}`);
    }
    note("    Name and price lived in the seller's Stripe account, not this dump.");
    note("    Recreate them in the dashboard; a guessed price would be a wrong charge.");
  }
}

/* ---------------------------------------------------------------------- run */

console.log(COMMIT ? "MODE: COMMIT (writing)" : "MODE: DRY RUN (nothing written)");
console.log(`source: ${file}`);

try {
  await importUsers();
  await importGuilds();
  await importWebsites();

  note("\n=== not imported, on purpose ===");
  note("  stripe_data.api_secret / websites.stripe_api_key");
  note("    Sellers' live Stripe secret keys. Connect uses an account id, never");
  note("    a key, so importing these would restore a vulnerability for nothing.");
  note("  withdraw_data.encrypted_blob, withdraws, credentials");
  note("    quickshop's payout history, not quickpay's to hold.");
  note("  shops / products / orders / vouchers / codes / themes");
  note("    quickshop tables. Import them from that repo.");

  console.log(
    COMMIT ? "\nDone. Re-run any time; it is idempotent." : "\nDry run only. Add --commit to write.",
  );
} finally {
  await prisma.$disconnect();
}
