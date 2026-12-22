import { cookies } from "next/headers";

import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { getSession } from "@/lib/session";
import { apiOwner } from "@/lib/workspace";
import { PLAN_FIELDS, featureCheck, planErrorResponse, PlanLimitError } from "@/lib/plan-features";
import { WORKSPACE_COOKIE, customPermissionsInput, isTeamRole, recordTeamEvent } from "@/lib/team";

export const dynamic = "force-dynamic";

/**
 * The owner sets a member's own permissions (Network). An empty list goes back to the role's defaults and is
 * allowed on every plan, so a seller who downgraded can still clear a set the server already ignores.
 */
async function setPermissions(owner, id, value) {
  const input = customPermissionsInput(value);
  if (input.error) return fail(input.error);
  const member = await prisma.teamMember.findFirst({ where: { id: String(id), sellerId: owner.sellerId }, select: { id: true, role: true, userId: true, permissions: true } });
  if (!member) return fail("Unknown member", 404);
  if (input.value.length > 0) {
    const seller = await prisma.user.findUnique({ where: { id: owner.sellerId }, select: PLAN_FIELDS });
    const check = featureCheck(seller, "advancedRoles");
    if (!check.allowed) return planErrorResponse(new PlanLimitError(check.message, { code: "plan_feature", upgrade: check.upgrade }));
  }
  const before = member.permissions ?? [];
  if (before.length === input.value.length && before.every((permission, index) => permission === input.value[index])) {
    return ok({ member: { id: member.id, role: member.role, permissions: before } });
  }
  await prisma.teamMember.update({ where: { id: member.id }, data: { permissions: input.value } });
  await recordTeamEvent(prisma, {
    sellerId: owner.sellerId,
    actorId: owner.userId,
    action: "member.permissions_changed",
    targetUserId: member.userId,
    detail: { from: before, to: input.value },
  });
  return ok({ member: { id: member.id, role: member.role, permissions: input.value } });
}

/** The owner changes a member's role, or their own permissions. */
export async function PATCH(request, { params }) {
  const owner = await apiOwner();
  if (owner.response) return owner.response;
  const { id } = await params;
  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }
  if (body && Object.hasOwn(body, "permissions") && !Object.hasOwn(body, "role")) return setPermissions(owner, id, body.permissions);
  if (!isTeamRole(body?.role)) return fail("Choose a role");
  const member = await prisma.teamMember.findFirst({ where: { id: String(id), sellerId: owner.sellerId }, select: { id: true, role: true, userId: true } });
  if (!member) return fail("Unknown member", 404);
  if (member.role === body.role) return ok({ member: { id: member.id, role: member.role } });
  await prisma.teamMember.update({ where: { id: member.id }, data: { role: body.role } });
  await recordTeamEvent(prisma, {
    sellerId: owner.sellerId,
    actorId: owner.userId,
    action: "member.role_changed",
    targetUserId: member.userId,
    detail: { from: member.role, to: body.role },
  });
  return ok({ member: { id: member.id, role: body.role } });
}

/** The owner removes a member, or a member leaves a team they are on. Access ends with the next request. */
export async function DELETE(_request, { params }) {
  const session = await getSession();
  const userId = session?.user?.id;
  if (!userId) return fail("Not signed in", 401);
  const { id } = await params;
  const member = await prisma.teamMember.findUnique({ where: { id: String(id) }, select: { id: true, sellerId: true, userId: true, role: true } });
  const leaving = member?.userId === userId;
  if (!member) return fail("Unknown member", 404);
  if (!leaving) {
    const owner = await apiOwner();
    if (owner.response) return owner.response;
    if (owner.sellerId !== member.sellerId) return fail("Unknown member", 404);
  }
  await prisma.teamMember.delete({ where: { id: member.id } });
  await recordTeamEvent(prisma, {
    sellerId: member.sellerId,
    actorId: userId,
    action: leaving ? "member.left" : "member.removed",
    targetUserId: member.userId,
    detail: { role: member.role },
  });
  if (leaving) {
    const store = await cookies();
    if (store.get(WORKSPACE_COOKIE)?.value === member.sellerId) store.delete(WORKSPACE_COOKIE);
  }
  return ok({ removed: true });
}
