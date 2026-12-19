import { after } from "next/server";

import { prisma } from "@/lib/prisma";
import { pruneDeliveries, runDueDeliveries } from "@/lib/webhook-deliveries";
import { pruneExports, runDueExports } from "@/lib/scheduled-exports";
import { pruneTeamData } from "@/lib/team";

// Background work: webhook retries, scheduled exports and their clean-up. Every item is claimed with a
// lease (FOR UPDATE SKIP LOCKED), so any number of runs can overlap safely, and an interrupted run's
// items are picked up again once their lease runs out. Runs are started by:
//   - kickJobs(), after the response to the bot's queue poll (every 15 seconds while the bot runs)
//   - the daily Vercel cron at /api/cron/jobs, which also prunes old data
const KICK_EVERY_MS = 30_000;
const MAINTAIN_EVERY_MS = 6 * 60 * 60_000;
let lastKick = 0;
let lastMaintenance = 0;

export async function runJobs({ budgetMs = 20_000, maintain = false, db = prisma } = {}) {
  const started = Date.now();
  const result = {};
  try {
    result.webhooks = await runDueDeliveries(db, { budgetMs: Math.round(budgetMs * 0.5) });
  } catch (error) {
    console.error("webhook retries failed:", error?.message || error);
  }
  try {
    result.exports = await runDueExports(db, { budgetMs: Math.max(1_000, budgetMs - (Date.now() - started)) });
  } catch (error) {
    console.error("scheduled exports failed:", error?.message || error);
  }
  if (maintain) {
    try {
      result.pruned = {
        webhooks: (await pruneDeliveries(db)).removed,
        exports: (await pruneExports(db)).removed,
      };
      await pruneTeamData(db);
    } catch (error) {
      console.error("background clean-up failed:", error?.message || error);
    }
  }
  return result;
}

/** Schedules a short run after the current response, at most every 30 seconds per server instance. */
export function kickJobs(now = Date.now()) {
  if (now - lastKick < KICK_EVERY_MS) return false;
  lastKick = now;
  const maintain = now - lastMaintenance >= MAINTAIN_EVERY_MS;
  if (maintain) lastMaintenance = now;
  try {
    after(() => runJobs({ budgetMs: 15_000, maintain }).catch((error) => console.error("background jobs failed:", error?.message || error)));
    return true;
  } catch (error) {
    console.error("could not schedule background jobs:", error?.message || error);
    return false;
  }
}
