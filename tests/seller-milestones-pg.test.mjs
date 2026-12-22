import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { loadModule } from "./helpers.mjs";
import { isLocalDatabase } from "../src/lib/database-config.mjs";

const url = process.env.QP_TEST_DATABASE_URL;
const skip = !url ? "set QP_TEST_DATABASE_URL to a local scratch database" : false;

test("a milestone claimed by many webhook deliveries at once is stored, and so posted, exactly once", { skip }, async () => {
  assert.ok(isLocalDatabase(new URL(url)), "QP_TEST_DATABASE_URL must point at a local database");
  const { PrismaClient } = await import("@prisma/client");
  const { PrismaPg } = await import("@prisma/adapter-pg");
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, max: 8 }) });
  // The real module, so the unique index on (targetId, key) is what keeps a milestone to one post.
  const { claimMilestone: claim } = await loadModule("src/lib/seller-notifications.js", {
    "@/lib/prisma": { prisma },
    "@/lib/rate-limit": { rateLimit: async () => ({ ok: true }), limitKey: (key) => key },
    "@/lib/discord-webhook": { discordWebhookUrl: (value) => value },
    "@/lib/stored-secret": { openSecret: () => null },
  });
  const targetId = `web_t${randomBytes(6).toString("hex")}`;
  try {
    const results = await Promise.all(Array.from({ length: 8 }, () => claim(prisma, "website", targetId, "sales:100")));
    assert.equal(results.filter(Boolean).length, 1);
    assert.equal(await prisma.sellerMilestone.count({ where: { targetId } }), 1);
    assert.equal(await claim(prisma, "website", targetId, "sales:200"), true, "the next milestone is its own row");
  } finally {
    await prisma.sellerMilestone.deleteMany({ where: { targetId } });
    await prisma.$disconnect();
  }
});
