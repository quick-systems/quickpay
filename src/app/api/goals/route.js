import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { parseGoalInput } from "@/lib/goal-progress";
import { GOAL_SELECT, progressOf, sellableProducts } from "@/lib/goals";
import { newOverlayToken } from "@/lib/tips";
import { serialiseGoal } from "@/lib/goal-view";

const GOALS_MAX = 25;

export async function POST(request) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);
  const userId = session.user.id;

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }

  const parsed = parseGoalInput(body, await sellableProducts(userId));
  if (parsed.error) return fail(parsed.error);

  const goal = await prisma.$transaction(async (tx) => {
    const live = await tx.user.updateMany({
      where: { id: userId, deletedAt: null, deletionRequestedAt: null },
      data: { updatedAt: new Date() },
    });
    if (!live.count) return "closed";
    if ((await tx.goal.count({ where: { ownerId: userId } })) >= GOALS_MAX) return "full";
    return tx.goal.create({ data: { ownerId: userId, overlayToken: newOverlayToken(), ...parsed.data }, select: GOAL_SELECT });
  });
  if (goal === "closed") return fail("This account is being deleted", 409);
  if (goal === "full") return fail(`You can have at most ${GOALS_MAX} goals. Delete one you no longer need.`, 409);

  return ok({ goal: serialiseGoal(goal, await progressOf(goal)) }, { status: 201 });
}
