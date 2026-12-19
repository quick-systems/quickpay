import { prisma } from "@/lib/prisma";
import { can, requireWorkspace, workspaceSeller } from "@/lib/workspace";
import { getT } from "@/lib/i18n-server";
import { quickpayLimits } from "@/lib/plan-features";
import { EXPORT_FREQUENCY_LABELS, EXPORT_KIND_LABELS, scheduleSeats } from "@/lib/scheduled-exports";
import { EXPORT_TIMEZONES } from "@/lib/export-periods";
import ExportSchedules from "@/components/dash/ExportSchedules";
import { PageHeader } from "@/components/dash/ui";

export const dynamic = "force-dynamic";

export default async function ExportsPage() {
  const workspace = await requireWorkspace("sales.export");
  const seller = await workspaceSeller(workspace);
  const t = await getT();
  const limits = quickpayLimits(seller);
  const affiliates = can(workspace.role, "affiliates.view");
  const now = new Date();

  const [schedules, files] = await Promise.all([
    prisma.exportSchedule.findMany({
      where: { sellerId: workspace.sellerId },
      orderBy: { createdAt: "asc" },
      select: { id: true, kind: true, frequency: true, scope: true, timezone: true, notify: true, active: true, nextRunAt: true, createdAt: true },
    }),
    prisma.exportFile.findMany({
      where: {
        sellerId: workspace.sellerId,
        ...(affiliates ? {} : { kind: "sales" }),
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      orderBy: [{ periodStart: "desc" }, { createdAt: "desc" }],
      take: 60,
      select: { id: true, scheduleId: true, kind: true, status: true, periodStart: true, periodEnd: true, rowCount: true, byteSize: true, attempts: true, error: true, readyAt: true, expiresAt: true, schedule: { select: { timezone: true } } },
    }),
  ]);
  const seats = scheduleSeats(schedules, seller);
  const day = (date, timeZone) => t.date(date, { dateStyle: "medium", timeZone });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow={t("SALES")}
        title={t("Scheduled exports")}
        description={t("A CSV of your sales or affiliate commissions every day, week or month, in the same format as Export CSV, from all your sales (not only what a chart shows). Files are encrypted and deleted after {days} days.", {
          days: limits.exportRetentionDays || 30,
        })}
      />
      <ExportSchedules
        canManage={can(workspace.role, "exports.manage")}
        allowAffiliates={affiliates}
        limit={limits.exportSchedules}
        retentionDays={limits.exportRetentionDays}
        timezones={EXPORT_TIMEZONES}
        schedules={schedules.map((schedule) => ({
          id: schedule.id,
          kind: schedule.kind,
          kindLabel: t(EXPORT_KIND_LABELS[schedule.kind]),
          frequencyLabel: t(EXPORT_FREQUENCY_LABELS[schedule.frequency]),
          scope: schedule.scope,
          timezone: schedule.timezone,
          notify: schedule.notify,
          active: schedule.active,
          covered: seats.covered.has(schedule.id),
          nextRun: `${t.date(schedule.nextRunAt, { dateStyle: "medium", timeStyle: "short", timeZone: schedule.timezone })}`,
        }))}
        files={files.map((file) => {
          const timeZone = file.schedule?.timezone ?? "UTC";
          const last = new Date(file.periodEnd.getTime() - 1);
          const from = day(file.periodStart, timeZone);
          const to = day(last, timeZone);
          return {
            id: file.id,
            kindLabel: t(EXPORT_KIND_LABELS[file.kind]),
            period: from === to ? from : t("{from} to {to}", { from, to }),
            status: file.status,
            rows: file.rowCount,
            bytes: file.byteSize,
            attempts: file.attempts,
            error: file.error,
            expires: file.expiresAt ? day(file.expiresAt, timeZone) : null,
          };
        })}
      />
    </div>
  );
}
