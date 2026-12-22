import { gunzipSync, gzipSync } from "node:zlib";

import { prisma } from "@/lib/prisma";
import { openBytes, sealBytes } from "@/lib/data-box";
import { SALE_EXPORT_SELECT, salesCsv } from "@/lib/sales-csv";
import { REFERRAL_CSV_HEADER, REFERRAL_EXPORT_SELECT, referralCsvRow, toCsv } from "@/lib/affiliates";
import { PLAN_FIELDS, quickpayLimits } from "@/lib/plan-features";
import { discordIdsFor, enqueueNotices } from "@/lib/notices";
import { EXPORT_FREQUENCIES, firstRunAt, isExportTimezone, periodForRun } from "@/lib/export-periods";
import { msg } from "@/lib/i18n";

// Scheduled exports. A schedule is claimed when it is due and writes one ExportFile row per period
// (unique per schedule and period, so a second worker or a retry never makes a duplicate). Files are
// then built from the complete sales data, gzip-compressed, sealed and kept for the plan's retention.

export const EXPORT_KINDS = Object.freeze(["sales", "affiliate_referrals"]);
export const EXPORT_SCOPES = Object.freeze(["period", "all"]);
export const EXPORT_KIND_LABELS = Object.freeze({ sales: msg("Sales"), affiliate_referrals: msg("Affiliate commissions") });
export const EXPORT_FREQUENCY_LABELS = Object.freeze({ daily: msg("Daily"), weekly: msg("Weekly"), monthly: msg("Monthly") });
export const MAX_ROWS = 100_000;
export const MAX_FILE_BYTES = 8 * 1024 * 1024;
export const MAX_FILE_ATTEMPTS = 5;
export const FILE_RETRY_MS = 15 * 60_000;
export const SCHEDULE_LEASE_MS = 5 * 60_000;
export const FILE_LEASE_MS = 10 * 60_000;
export const FAILED_FILE_DAYS = 30;
// A schedule that fell behind catches up at most this many periods in one go.
const CATCH_UP = 31;
const DAY_MS = 86_400_000;
const fileContext = (id) => `export-file:${id}`;

export class ExportTooLargeError extends Error {
  constructor() {
    super("too_large");
    this.name = "ExportTooLargeError";
  }
}

/** Checks what a seller sent for a new schedule. */
export function scheduleInput(body, { locale = "en" } = {}) {
  const value = body && typeof body === "object" ? body : {};
  if (!EXPORT_KINDS.includes(value.kind)) return { error: msg("Choose what to export") };
  if (!EXPORT_FREQUENCIES.includes(value.frequency)) return { error: msg("Choose how often") };
  const scope = value.scope ?? "period";
  if (!EXPORT_SCOPES.includes(scope)) return { error: msg("Choose what each file covers") };
  const timezone = value.timezone ?? "UTC";
  if (!isExportTimezone(timezone)) return { error: msg("Choose a time zone from the list") };
  return {
    data: { kind: value.kind, frequency: value.frequency, scope, timezone, notify: value.notify !== false, locale: locale === "pl" ? "pl" : "en" },
  };
}

/** Which of a seller's schedules their plan covers now, oldest first. The rest are paused, not deleted. */
export function scheduleSeats(schedules, seller) {
  const limit = quickpayLimits(seller).exportSchedules;
  const ordered = [...schedules].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt) || String(a.id).localeCompare(String(b.id)));
  return { limit, covered: new Set(ordered.slice(0, limit).map((schedule) => schedule.id)) };
}

export async function createSchedule(db, { sellerId, createdById, data, now = new Date() }) {
  return db.exportSchedule.create({
    data: { ...data, sellerId, createdById, nextRunAt: firstRunAt(data.frequency, data.timezone, now) },
  });
}

/** Takes due schedules for this worker; rows another worker holds are skipped. */
async function claimSchedules(db, now, limit) {
  return db.$queryRaw`
    UPDATE "quicksystems"."export_schedules" s
    SET "lockedUntil" = ${new Date(now.getTime() + SCHEDULE_LEASE_MS)}
    WHERE s."id" IN (
      SELECT "id" FROM "quicksystems"."export_schedules"
      WHERE "active" AND "nextRunAt" <= ${now} AND ("lockedUntil" IS NULL OR "lockedUntil" < ${now})
      ORDER BY "nextRunAt"
      LIMIT ${limit}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING s."id", s."sellerId", s."kind", s."frequency", s."timezone", s."nextRunAt", s."createdAt"`;
}

/** Turns due schedule runs into pending files and moves each schedule on to its next run. */
export async function queueDueFiles(db = prisma, now = new Date(), limit = 20) {
  const claimed = await claimSchedules(db, now, limit);
  let queued = 0;
  for (const schedule of claimed) {
    const [seller, siblings] = await Promise.all([
      db.user.findUnique({ where: { id: schedule.sellerId }, select: { deletedAt: true, ...PLAN_FIELDS } }),
      db.exportSchedule.findMany({ where: { sellerId: schedule.sellerId }, select: { id: true, createdAt: true } }),
    ]);
    const covered = seller && !seller.deletedAt && scheduleSeats(siblings, seller).covered.has(schedule.id);
    let runAt = new Date(schedule.nextRunAt);
    const files = [];
    for (let i = 0; i < CATCH_UP && runAt <= now; i += 1) {
      const period = periodForRun(schedule.frequency, schedule.timezone, runAt);
      // A plan that no longer covers the schedule pauses it: periods pass without files.
      if (covered) {
        files.push({
          scheduleId: schedule.id,
          sellerId: schedule.sellerId,
          kind: schedule.kind,
          periodStart: period.start,
          periodEnd: period.end,
          status: "pending",
          nextAttemptAt: now,
        });
      }
      runAt = period.nextRunAt;
    }
    if (runAt <= now) runAt = periodForRun(schedule.frequency, schedule.timezone, now).nextRunAt;
    if (files.length) queued += (await db.exportFile.createMany({ data: files, skipDuplicates: true })).count;
    await db.exportSchedule.update({ where: { id: schedule.id }, data: { nextRunAt: runAt, lockedUntil: null } });
  }
  return queued;
}

async function claimFiles(db, now, limit) {
  return db.$queryRaw`
    UPDATE "quicksystems"."export_files" f
    SET "lockedUntil" = ${new Date(now.getTime() + FILE_LEASE_MS)}
    WHERE f."id" IN (
      SELECT "id" FROM "quicksystems"."export_files"
      WHERE "status" = 'pending' AND "nextAttemptAt" <= ${now} AND ("lockedUntil" IS NULL OR "lockedUntil" < ${now})
      ORDER BY "nextAttemptAt"
      LIMIT ${limit}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING f."id", f."scheduleId", f."sellerId", f."kind", f."periodStart", f."periodEnd", f."attempts"`;
}

/** The CSV for a file, from every matching row: exports never use plan-limited chart data. */
export async function buildCsv(db, { sellerId, kind, scope, periodStart, periodEnd }) {
  const createdAt = scope === "all" ? { lt: periodEnd } : { gte: periodStart, lt: periodEnd };
  if (kind === "affiliate_referrals") {
    const rows = await db.affiliateReferral.findMany({
      where: { sellerId, createdAt },
      orderBy: { createdAt: "desc" },
      take: MAX_ROWS + 1,
      select: REFERRAL_EXPORT_SELECT,
    });
    if (rows.length > MAX_ROWS) throw new ExportTooLargeError();
    const seller = await db.user.findUnique({ where: { id: sellerId }, select: { affiliateHoldDays: true } });
    const hold = seller?.affiliateHoldDays === undefined || seller?.affiliateHoldDays === null ? {} : { holdDays: seller.affiliateHoldDays };
    return { csv: toCsv(REFERRAL_CSV_HEADER, rows.map((row) => referralCsvRow(row, hold))), rowCount: rows.length };
  }
  const rows = await db.sale.findMany({
    where: { sellerId, createdAt },
    orderBy: { createdAt: "desc" },
    take: MAX_ROWS + 1,
    select: SALE_EXPORT_SELECT,
  });
  if (rows.length > MAX_ROWS) throw new ExportTooLargeError();
  return { csv: salesCsv(rows), rowCount: rows.length };
}

const NOTICE = {
  en: {
    title: "Your export is ready",
    body: (label, period) => `Your scheduled ${label} export for ${period} is ready. Download it in the quickpay dashboard under Sales, Scheduled exports.`,
    kinds: { sales: "sales", affiliate_referrals: "affiliate commissions" },
  },
  pl: {
    title: "Twój eksport jest gotowy",
    body: (label, period) => `Zaplanowany eksport (${label}) za okres ${period} jest gotowy. Pobierzesz go w panelu quickpay: Sprzedaż, Zaplanowane eksporty.`,
    kinds: { sales: "sprzedaż", affiliate_referrals: "prowizje partnerów" },
  },
};

export function periodLabel(start, end, timeZone, locale = "en") {
  const format = new Intl.DateTimeFormat(locale === "pl" ? "pl-PL" : "en-GB", { timeZone, day: "numeric", month: "short", year: "numeric" });
  const last = new Date(new Date(end).getTime() - 1);
  const a = format.format(new Date(start));
  const b = format.format(last);
  return a === b ? a : `${a} ${locale === "pl" ? "do" : "to"} ${b}`;
}

async function notifyReady(db, schedule, file) {
  const ids = await discordIdsFor([file.sellerId], db);
  const discordUserId = ids.get(file.sellerId);
  if (!discordUserId) return;
  const text = NOTICE[schedule.locale] ?? NOTICE.en;
  await enqueueNotices(db, [
    {
      discordUserId,
      kind: "export_ready",
      title: text.title,
      body: text.body(text.kinds[file.kind] ?? file.kind, periodLabel(file.periodStart, file.periodEnd, schedule.timezone, schedule.locale)),
    },
  ]);
}

/**
 * Builds one claimed file. Failures are retried a few times, then the file is marked failed. Writes use
 * updateMany: a schedule deleted while its file is being built takes the file with it, and that must not stop
 * the rest of the run.
 */
export async function buildFile(db, file, now = new Date()) {
  const [schedule, seller] = await Promise.all([
    db.exportSchedule.findUnique({ where: { id: file.scheduleId }, select: { scope: true, timezone: true, notify: true, locale: true } }),
    db.user.findUnique({ where: { id: file.sellerId }, select: { deletedAt: true, ...PLAN_FIELDS } }),
  ]);
  if (!schedule || !seller || seller.deletedAt) {
    await db.exportFile.updateMany({ where: { id: file.id }, data: { status: "failed", error: "schedule_gone", lockedUntil: null } });
    return { ok: false };
  }
  try {
    const { csv, rowCount } = await buildCsv(db, { sellerId: file.sellerId, kind: file.kind, scope: schedule.scope, periodStart: file.periodStart, periodEnd: file.periodEnd });
    const packed = gzipSync(Buffer.from(csv, "utf8"));
    if (packed.length > MAX_FILE_BYTES) throw new ExportTooLargeError();
    const content = sealBytes(packed, fileContext(file.id));
    const days = Math.max(1, quickpayLimits(seller).exportRetentionDays || 1);
    const saved = await db.exportFile.updateMany({
      where: { id: file.id },
      data: {
        status: "ready",
        content,
        rowCount,
        byteSize: Buffer.byteLength(csv, "utf8"),
        readyAt: now,
        expiresAt: new Date(now.getTime() + days * DAY_MS),
        attempts: file.attempts + 1,
        error: null,
        nextAttemptAt: null,
        lockedUntil: null,
      },
    });
    if (!saved.count) return { ok: false };
    if (schedule.notify) {
      try {
        await notifyReady(db, schedule, file);
      } catch (error) {
        console.error(`export ${file.id} is ready but the Discord message could not be queued:`, error?.message || error);
      }
    }
    return { ok: true };
  } catch (error) {
    const attempts = file.attempts + 1;
    const tooLarge = error instanceof ExportTooLargeError;
    const giveUp = tooLarge || attempts >= MAX_FILE_ATTEMPTS;
    if (!tooLarge) console.error(`export ${file.id} attempt ${attempts} failed:`, error?.message || error);
    await db.exportFile.updateMany({
      where: { id: file.id },
      data: {
        attempts,
        status: giveUp ? "failed" : "pending",
        error: tooLarge ? "too_large" : "build_failed",
        nextAttemptAt: giveUp ? null : new Date(now.getTime() + FILE_RETRY_MS * attempts),
        lockedUntil: null,
      },
    });
    return { ok: false };
  }
}

export async function runDueExports(db = prisma, { budgetMs = 30_000 } = {}) {
  const started = Date.now();
  const queued = await queueDueFiles(db, new Date());
  let built = 0;
  let failed = 0;
  while (Date.now() - started < budgetMs) {
    const files = await claimFiles(db, new Date(), 3);
    if (!files.length) break;
    for (const file of files) {
      const result = await buildFile(db, file, new Date());
      if (result.ok) built += 1;
      else failed += 1;
    }
  }
  return { queued, built, failed };
}

/** The CSV text of a ready file, or null when it expired or cannot be opened. */
export function fileCsv(file, now = new Date()) {
  if (!file || file.status !== "ready" || !file.content) return null;
  if (file.expiresAt && new Date(file.expiresAt) <= now) return null;
  try {
    return gunzipSync(openBytes(Buffer.from(file.content), fileContext(file.id))).toString("utf8");
  } catch {
    return null;
  }
}

export function fileName(file, timeZone = "UTC") {
  const day = (date) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(date));
  const last = new Date(new Date(file.periodEnd).getTime() - 1);
  const kind = file.kind === "affiliate_referrals" ? "affiliate-commissions" : "sales";
  const [first, final] = [day(file.periodStart), day(last)];
  return `quickpay-${kind}-${first === final ? first : `${first}-to-${final}`}.csv`;
}

/** Expired files and old failures go; nothing is kept past its plan's retention. */
export async function pruneExports(db = prisma, now = new Date()) {
  const expired = await db.exportFile.deleteMany({ where: { expiresAt: { lt: now } } });
  const failed = await db.exportFile.deleteMany({ where: { status: "failed", createdAt: { lt: new Date(now.getTime() - FAILED_FILE_DAYS * DAY_MS) } } });
  return { removed: expired.count + failed.count };
}
