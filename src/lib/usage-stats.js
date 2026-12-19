import { unstable_cache } from "next/cache";

import { prisma } from "@/lib/prisma";
import { toUsd, usageTotals } from "@/content/stats";

const TIMEOUT_MS = 3_000;

const liveCounts = unstable_cache(
  async () => {
    const [servers, websites, buyers, sums] = await Promise.all([
      prisma.guild.count({ where: { botAdded: true } }),
      prisma.website.count(),
      prisma.$queryRaw`
        SELECT count(DISTINCT COALESCE(lower(s."customerEmail"), 'discord:' || s."discordUserId"))::int AS "count"
        FROM "quicksystems"."sales" s
        WHERE s."customerEmail" IS NOT NULL OR s."discordUserId" IS NOT NULL`,
      prisma.sale.groupBy({ by: ["currency"], where: { refundedAt: null }, _sum: { amount: true } }),
    ]);
    return {
      servers,
      websites,
      buyers: Number(buyers[0]?.count ?? 0),
      salesVolume: toUsd(sums.map((row) => ({ currency: row.currency, amount: Number(row._sum.amount ?? 0) }))),
    };
  },
  ["landing-usage"],
  { revalidate: 3600 }
);

// The offsets alone when the database is slow or down, so the landing page never fails on it.
export async function usageStats() {
  let timer;
  try {
    const live = await Promise.race([
      liveCounts(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), TIMEOUT_MS);
      }),
    ]);
    return usageTotals(live);
  } catch {
    return usageTotals();
  } finally {
    clearTimeout(timer);
  }
}
