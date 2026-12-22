import { readFileSync } from "fs";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import "dotenv/config";

import { databaseConfig } from "../src/lib/database-config.mjs";
import {
  foldEmail,
  guildPlan,
  legacyOwnerId,
  ownersByName,
  rows as parseRows,
  statements,
  toOrigin,
  validEmail,
  validGuildId,
  validUserId,
  userPlan,
  websitePlan,
} from "./legacy-dump.mjs";

const file = process.argv[2];
const COMMIT = process.argv.includes("--commit");
// A website whose dump row has no owner id is matched to its owner by display name only when the operator says so.
const TRUST_OWNER_NAMES = process.argv.includes("--trust-owner-names");

if (!file) {
  console.error("usage: node scripts/import-legacy.mjs <dump.sql> [--commit] [--trust-owner-names]");
  process.exit(1);
}

const sql = readFileSync(file, "utf8");

const dump = statements(sql);
const rows = (table) => parseRows(dump, table);

const json = (value) => {
  if (!value) return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
};


function mapNotifications(legacy) {
  if (!legacy) return null;
  return {
    checkoutStarted: Boolean(legacy.on_payment_init),
    paymentSuccess: Boolean(legacy.on_payment_success),
    paymentFailed: Boolean(legacy.on_payment_failure),
  };
}


const prisma = new PrismaClient({
  adapter: new PrismaPg(databaseConfig(process.env.DATABASE_URL)),
});

const log = [];
const note = (line) => {
  log.push(line);
  console.log(line);
};

const skipped = new Map();
const skip = (stage, reason, line) => {
  const key = `${stage} ${reason}`;
  skipped.set(key, (skipped.get(key) ?? 0) + 1);
  note(line);
};

const SKIP_REASON = {
  ambiguous: "several accounts in the new app share this email ignoring case; resolve by hand",
  deleted: "this account was deleted in the new app; never restored",
  taken: "the legacy id belongs to another account in the new app; resolve by hand",
  maybe_deleted: "no account with this email exists and account deletions have run, so it may have been erased; not recreated",
};

async function usersByEmail(email) {
  const folded = foldEmail(email);
  if (!folded) return [];
  return prisma.$queryRaw`
    SELECT "id", "accountType", "name", "deletedAt", "deletionRequestedAt"
    FROM "quicksystems"."users"
    WHERE lower(btrim("email")) = ${folded}
    LIMIT 2`;
}

async function deletionsExist() {
  const found = await prisma.$queryRaw`
    SELECT 1 AS "found" FROM "quicksystems"."account_deletions" WHERE "status" = 'completed' LIMIT 1`;
  return found.length > 0;
}

let deletionsChecked = null;
const erased = async () => (deletionsChecked ??= await deletionsExist());

async function importUsers() {
  const legacy = rows("users");
  note(`\n=== users (${legacy.length} in dump) ===`);
  let created = 0;
  let updated = 0;

  for (const u of legacy) {
    if (!u.email) {
      skip("users", "no_email", `  SKIP    user id=${String(u.id).slice(0, 40)} - no email, so it cannot be matched to a sign-in`);
      continue;
    }
    if (!validEmail(u.email) || !validUserId(u.id)) {
      skip("users", "malformed", `  SKIP    user id=${String(u.id).slice(0, 40)} - id or email is malformed`);
      continue;
    }

    const matches = await usersByEmail(u.email);
    const byId = matches.length
      ? null
      : await prisma.user.findUnique({ where: { id: u.id }, select: { id: true, deletedAt: true, deletionRequestedAt: true } });
    const plan = userPlan(matches, byId, { deletionsExist: await erased() });
    const existing = matches[0];

    const balance = Number(u.balance || 0);
    const sold = Number(u.products_sold || 0);

    if (SKIP_REASON[plan]) {
      skip("users", plan, `  SKIP    user id=${u.id} - ${SKIP_REASON[plan]}`);
      continue;
    }

    if (plan === "update") {
      note(`  update  ${u.email}  (keeps plan ${existing.accountType})`);
      updated += 1;
      if (COMMIT) {
        await prisma.user.updateMany({
          where: { id: existing.id, deletedAt: null, deletionRequestedAt: null },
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
            id: u.id,
            email: foldEmail(u.email),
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
    if (!validGuildId(g.guild_id)) {
      skip("guilds", "malformed", `  SKIP    guild ${String(g.guild_id).slice(0, 40)} - not a Discord id`);
      continue;
    }

    const conf = json(g.webhook_notifications);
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

    const existing = await prisma.guild.findUnique({ where: { id: g.guild_id }, select: { id: true, name: true } });
    const plan = guildPlan(existing);
    if (plan === "keep") {
      skip("guilds", "exists", `  SKIP    ${g.guild_id} - already set up in the new app; its settings are newer than the dump`);
      continue;
    }
    if (plan === "fill") {
      note(`  fill    ${g.guild_id}  name only; every other setting in the new app is kept`);
      if (COMMIT && data.name) {
        await prisma.guild.updateMany({ where: { id: g.guild_id, name: null }, data: { name: data.name } });
      }
      continue;
    }

    if (COMMIT) {
      await prisma.guild.createMany({ data: [{ id: g.guild_id, ...data }], skipDuplicates: true });
    }
  }
  note("  -> owners left unset; each is claimed when its owner re-adds the bot");
}

async function importWebsites() {
  const legacy = rows("websites");
  const ownerOf = ownersByName(rows("users"));

  note(`\n=== websites (${legacy.length} in dump) ===`);
  const orphanedButtons = [];

  for (const w of legacy) {
    const origin = toOrigin(w.domain);
    if (!origin) {
      skip("websites", "malformed", `  SKIP    id=${String(w.id).slice(0, 40)} - domain "${String(w.domain).slice(0, 80)}" is not parseable`);
      continue;
    }

    const { email, ambiguous, byName } = ownerOf(w.owner_name, legacyOwnerId(w));
    if (ambiguous) {
      skip("websites", "ambiguous", `  SKIP    ${origin} - several legacy users match its owner "${w.owner_name}"; assign it by hand`);
      continue;
    }
    if (byName && !TRUST_OWNER_NAMES) {
      skip("websites", "name_only", `  SKIP    ${origin} - its owner is known only by the name "${w.owner_name}"; check it and assign it by hand, or re-run with --trust-owner-names`);
      continue;
    }
    if (byName) note(`  BY NAME ${origin} - owner "${w.owner_name}" matched by name (--trust-owner-names)`);
    const owners = email ? await usersByEmail(email) : [];
    const owner = owners.length === 1 ? owners[0] : null;

    if (owners.length > 1) {
      skip("websites", "ambiguous", `  SKIP    ${origin} - several accounts share the owner's email ignoring case; assign it by hand`);
      continue;
    }
    if (owner && (owner.deletedAt || owner.deletionRequestedAt)) {
      skip("websites", "deleted", `  SKIP    ${origin} - its owner deleted their account; never restored`);
      continue;
    }
    if (!owner && email && (await erased())) {
      skip("websites", "maybe_deleted", `  SKIP    ${origin} - its owner has no account and account deletions have run, so it may have been erased; not recreated`);
      continue;
    }
    if (!owner) {
      skip("websites", "no_owner", `  SKIP    ${origin} - owner "${w.owner_name}" not found; import users first`);
      continue;
    }

    const all = await prisma.website.findMany({
      select: { id: true, ownerId: true, domain: true, redirectUrl: true, subscriptionId: true },
    });
    const existing = all.find((row) => toOrigin(row.domain) === origin);
    const plan = websitePlan(existing, owner.id);

    if (plan === "conflict") {
      note(
        `  CONFLICT ${origin} - held by user ${existing.ownerId} in the new app, legacy owner ${email}; not changed, resolve by hand`,
      );
      continue;
    }

    const buttons = json(w.checkout_buttons);
    if (buttons) {
      for (const [slot, b] of Object.entries(buttons)) {
        orphanedButtons.push({ origin, slot, product: b?.product ?? "?" });
      }
    }

    const data = {
      ownerId: owner.id,
      domain: origin,
      redirectUrl: existing?.redirectUrl ?? w.redirect_url ?? null,
      subscribed: w.has_subscribed === "1",
      subscriptionId: existing?.subscriptionId ?? w.subscription_id ?? null,
    };

    if (plan === "update") {
      const rename = existing.domain !== origin ? `  (normalising "${existing.domain}")` : "";
      note(`  update  ${origin}  owner=${email} sub=${data.subscribed}${rename}`);
      if (COMMIT) await prisma.website.update({ where: { id: existing.id }, data });
    } else {
      note(`  create  ${origin}  owner=${email} sub=${data.subscribed}`);
      // A site carried over from the old app was in use before domain verification existed, so it counts as verified,
      // like every website the verification migration found.
      if (COMMIT) await prisma.website.create({ data: { ...data, domainVerifiedAt: new Date(), domainClaimedAt: new Date() } });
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


console.log(COMMIT ? "MODE: COMMIT (writing)" : "MODE: DRY RUN (nothing written)");
console.log(`source: ${file}`);

try {
  await importUsers();
  await importGuilds();
  await importWebsites();

  const summary = [...skipped].map(([key, count]) => `${key} ${count}`).join(", ");
  note(`\n=== skipped: ${summary || "nothing"} ===`);

  note("\n=== not imported, on purpose ===");
  note("  stripe_data.api_secret / websites.stripe_api_key");
  note("    Sellers' live Stripe secret keys. Connect uses an account id, never");
  note("    a key, so importing these would restore a vulnerability for nothing.");
  note("  withdraw_data.encrypted_blob, withdraws, credentials");
  note("    quickshop's payout history, not quickpay's to hold.");
  note("  shops / products / orders / vouchers / codes / themes");
  note("    quickshop tables. Import them from that repo.");

  console.log(
    COMMIT
      ? "\nDone. A re-run skips rows already imported and never restores a deleted account."
      : "\nDry run only. Add --commit to write.",
  );
} finally {
  await prisma.$disconnect();
}
