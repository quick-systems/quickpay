import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { apiWorkspace } from "@/lib/workspace";
import { getLang } from "@/lib/i18n-server";
import { PLAN_FIELDS, quickpayLimits } from "@/lib/plan-features";
import { createSchedule, scheduleInput } from "@/lib/scheduled-exports";

export const dynamic = "force-dynamic";

export async function POST(request) {
  const workspace = await apiWorkspace("exports.manage");
  if (workspace.response) return workspace.response;
  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }
  const input = scheduleInput(body, { locale: await getLang() });
  if (input.error) return fail(input.error);

  const [seller, count] = await Promise.all([
    prisma.user.findUnique({ where: { id: workspace.sellerId }, select: { deletedAt: true, deletionRequestedAt: true, ...PLAN_FIELDS } }),
    prisma.exportSchedule.count({ where: { sellerId: workspace.sellerId } }),
  ]);
  if (!seller || seller.deletedAt || seller.deletionRequestedAt) return fail("This account is being deleted", 409);
  const allowed = quickpayLimits(seller).exportSchedules;
  if (allowed === 0) return fail("Scheduled exports come with the Pro and Network plans", 402);
  if (count >= allowed) return fail("Your plan has no room for another schedule. Delete one first.", 409);

  const schedule = await createSchedule(prisma, { sellerId: workspace.sellerId, createdById: workspace.userId, data: input.data });
  return ok({ schedule: { id: schedule.id, nextRunAt: schedule.nextRunAt } });
}
