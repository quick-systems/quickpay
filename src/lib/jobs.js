import { after } from "next/server";

import { prisma } from "@/lib/prisma";
import { pruneDeliveries, runDueDeliveries } from "@/lib/webhook-deliveries";
import { pruneExports, runDueExports } from "@/lib/scheduled-exports";
import { pruneTeamData } from "@/lib/team";
import { reconcileRoleSubscriptionCheckouts } from "@/lib/role-subscription-sync";
import { reconcileWebsiteSubscriptions, sweepEndedAccess } from "@/lib/website-subscription-sync";
import { isStripeConfigured } from "@/lib/stripe";
import { sweepStockHolds } from "@/lib/product-stock";

// Background work: webhook retries, scheduled exports, their clean-up and the role subscription backstop. Every item is claimed with a
// lease (FOR UPDATE SKIP LOCKED), so any number of runs can overlap safely, and an interrupted run's
// items (a restart, a timeout) are picked up again once their lease runs out. Runs are started by:
//   - kickJobs(), after the response to the bot's queue poll (every 15 seconds while the bot runs)
//   - the Vercel cron at /api/cron/retries every 5 minutes, so retries stay on time while the bot is down
//   - the daily Vercel cron at /api/cron/jobs, the fallback, which also prunes old data
const KICK_EVERY_MS = 30_000;
const MAINTAIN_EVERY_MS = 6 * 60 * 60_000;
let lastKick = 0;
let lastMaintenance = 0;

// A retry this far past its time means no run has reached it: worth a line in the logs.
export const OVERDUE_AFTER_MS = 15 * 60_000;

export async function overdueDeliveries(db = prisma, now = new Date()) {
  return db.webhookDelivery.count({
    where: { status: { in: ["pending", "retrying"] }, nextAttemptAt: { lt: new Date(now.getTime() - OVERDUE_AFTER_MS) } },
  });
}

export async function runJobs({ budgetMs = 20_000, maintain = false, db = prisma, source = "kick", log = console } = {}) {
  const started = Date.now();
  const result = {};
  // Measured before the run: what was already late when this run began.
  if (source !== "kick") {
    try {
      result.overdue = await overdueDeliveries(db);
      if (result.overdue) log.warn(`[jobs] ${result.overdue} webhook retries are more than 15 minutes overdue (source=${source})`);
    } catch (error) {
      log.error("[jobs] could not count overdue webhook retries:", error?.message || error);
    }
  }
  try {
    result.webhooks = await runDueDeliveries(db, { budgetMs: Math.round(budgetMs * 0.5) });
  } catch (error) {
    log.error("[jobs] webhook retries failed:", error?.message || error);
  }
  try {
    result.exports = await runDueExports(db, { budgetMs: Math.max(1_000, budgetMs - (Date.now() - started)) });
  } catch (error) {
    log.error("[jobs] scheduled exports failed:", error?.message || error);
  }
  // Stock held by checkouts whose expiry passed without word from Stripe. Those units already stopped counting
  // at their expiry; this only marks them released so the holds table says what happened.
  try {
    const released = await sweepStockHolds(db);
    if (released) result.stockHolds = released;
  } catch (error) {
    log.error("[jobs] stock hold sweep failed:", error?.message || error);
  }

  // Website subscriptions whose access ran out (a grace period after a failed renewal) tell the seller's backend now,
  // not at the next Stripe event. Only the database is read.
  try {
    const ended = await sweepEndedAccess();
    if (ended) result.endedAccess = ended;
  } catch (error) {
    log.error("[jobs] ending website subscription access failed:", error?.message || error);
  }
  if (maintain) {
    try {
      result.pruned = {
        webhooks: (await pruneDeliveries(db)).removed,
        exports: (await pruneExports(db)).removed,
      };
      await pruneTeamData(db);
    } catch (error) {
      log.error("[jobs] background clean-up failed:", error?.message || error);
    }
    // Role subscription checkouts whose webhooks never arrived are read back from Stripe and recorded.
    if (isStripeConfigured()) {
      try {
        result.roleSubscriptions = await reconcileRoleSubscriptionCheckouts();
        const { recorded, expired, failed } = result.roleSubscriptions;
        if (recorded || expired || failed) log.info(`[jobs] role subscription checkouts ${JSON.stringify(result.roleSubscriptions)}`);
      } catch (error) {
        log.error("[jobs] role subscription reconciliation failed:", error?.message || error);
      }
      // Website subscription checkouts and renewals whose webhooks never arrived are read back from Stripe.
      try {
        result.websiteSubscriptions = await reconcileWebsiteSubscriptions();
        const { recorded, refreshed, failed, ended } = result.websiteSubscriptions;
        if (recorded || refreshed || failed || ended) log.info(`[jobs] website subscriptions ${JSON.stringify(result.websiteSubscriptions)}`);
      } catch (error) {
        log.error("[jobs] website subscription reconciliation failed:", error?.message || error);
      }
    }
  }
  // One line per run that did something, so the logs show when retries go out and from where.
  const webhooks = result.webhooks ?? { sent: 0, failed: 0 };
  const worked = webhooks.sent + webhooks.failed + Object.values(result.exports ?? {}).reduce((sum, n) => sum + (Number(n) || 0), 0);
  if (worked) {
    log.info(`[jobs] source=${source} webhooks sent=${webhooks.sent} failed=${webhooks.failed} exports=${JSON.stringify(result.exports ?? {})} in ${Date.now() - started}ms`);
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
    after(() => runJobs({ budgetMs: 15_000, maintain, source: "kick" }).catch((error) => console.error("[jobs] background jobs failed:", error?.message || error)));
    return true;
  } catch (error) {
    console.error("could not schedule background jobs:", error?.message || error);
    return false;
  }
}
