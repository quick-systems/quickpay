import { createHash } from "node:crypto";

import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";

// Referral link visits, counted per affiliate per day. A visitor's network counts once per affiliate
// per UTC day (several buttons on one page, or reloads, do not add up). No address is stored: the
// once-a-day check keys on a hash, and the table holds only daily totals.
// Counting started on this date; earlier periods have no visit data and reports say so.
export const VISITS_TRACKED_SINCE = "2026-12-19";

export const visitDay = (now = new Date()) => now.toISOString().slice(0, 10);

export async function countAffiliateVisit({ affiliateId, sellerId, client, now = new Date(), db = prisma, limit = rateLimit }) {
  if (!affiliateId || !sellerId || !client || client === "unknown") return false;
  const day = visitDay(now);
  const key = createHash("sha256").update(`${affiliateId}\u0000${client}\u0000${day}`).digest("hex");
  const first = await limit(`aff-visit:${key}`, { limit: 1, windowMs: 86_400_000 });
  if (!first.ok) return false;
  await db.$executeRaw`
    INSERT INTO "quicksystems"."affiliate_visits" ("affiliateId", "day", "sellerId", "visits")
    VALUES (${affiliateId}, ${day}::date, ${sellerId}, 1)
    ON CONFLICT ("affiliateId", "day") DO UPDATE SET "visits" = "affiliate_visits"."visits" + 1`;
  return true;
}

/** Never lets counting break the page or button that triggered it. */
export async function countAffiliateVisitSafely(input) {
  try {
    return await countAffiliateVisit(input);
  } catch (error) {
    console.error("affiliate visit not counted:", error?.message || error);
    return false;
  }
}
