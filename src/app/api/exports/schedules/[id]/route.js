import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { apiWorkspace } from "@/lib/workspace";
import { periodForRun, periodStart, nextPeriodStart, RUN_DELAY_MS } from "@/lib/export-periods";

export const dynamic = "force-dynamic";

/** Pauses or resumes a schedule, or turns its Discord message on or off. */
export async function PATCH(request, { params }) {
  const workspace = await apiWorkspace("exports.manage");
  if (workspace.response) return workspace.response;
  const { id } = await params;
  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }
  const schedule = await prisma.exportSchedule.findFirst({ where: { id: String(id), sellerId: workspace.sellerId }, select: { id: true, active: true, frequency: true, timezone: true } });
  if (!schedule) return fail("Unknown schedule", 404);
  const data = {};
  if (typeof body?.notify === "boolean") data.notify = body.notify;
  if (typeof body?.active === "boolean" && body.active !== schedule.active) {
    data.active = body.active;
    // Resuming starts with the period under way, so no backlog of missed periods appears at once.
    if (body.active) data.nextRunAt = new Date(nextPeriodStart(schedule.frequency, schedule.timezone, periodStart(schedule.frequency, schedule.timezone, new Date())).getTime() + RUN_DELAY_MS);
  }
  if (!Object.keys(data).length) return fail("Nothing to change");
  const updated = await prisma.exportSchedule.update({ where: { id: schedule.id }, data, select: { id: true, active: true, notify: true, nextRunAt: true } });
  return ok({ schedule: updated, period: periodForRun(schedule.frequency, schedule.timezone, updated.nextRunAt) });
}

/** Deletes a schedule and the files it made. */
export async function DELETE(_request, { params }) {
  const workspace = await apiWorkspace("exports.manage");
  if (workspace.response) return workspace.response;
  const { id } = await params;
  const removed = await prisma.exportSchedule.deleteMany({ where: { id: String(id), sellerId: workspace.sellerId } });
  if (!removed.count) return fail("Unknown schedule", 404);
  return ok({ deleted: true });
}
