import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { parseGoalInput } from "@/lib/goal-progress";
import { GOAL_SELECT, progressOf, sellableProducts } from "@/lib/goals";
import { newOverlayToken } from "@/lib/tips";
import { serialiseGoal } from "@/lib/goal-view";

async function ownedGoal(id, userId) {
  return prisma.goal.findFirst({ where: { id, ownerId: userId }, select: GOAL_SELECT });
}

export async function PATCH(request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  const { id } = await params;
  const current = await ownedGoal(id, session.user.id);
  if (!current) return fail("Unknown goal", 404);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }

  let data;
  if (body?.regenerate === true) {
    data = { overlayToken: newOverlayToken() };
  } else {
    const parsed = parseGoalInput(body, await sellableProducts(session.user.id), { current });
    if (parsed.error) return fail(parsed.error);
    data = parsed.data;
  }
  if (!Object.keys(data).length) return fail("Nothing to update");

  const goal = await prisma.goal.update({ where: { id }, data, select: GOAL_SELECT });
  return ok({ goal: serialiseGoal(goal, await progressOf(goal)) });
}

export async function DELETE(request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  const { id } = await params;
  const deleted = await prisma.goal.deleteMany({ where: { id, ownerId: session.user.id } });
  if (!deleted.count) return fail("Unknown goal", 404);
  return ok({ deleted: true });
}
