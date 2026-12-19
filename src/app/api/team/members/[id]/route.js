import { cookies } from "next/headers";

import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { getSession } from "@/lib/session";
import { apiOwner } from "@/lib/workspace";
import { WORKSPACE_COOKIE, isTeamRole, recordTeamEvent } from "@/lib/team";

export const dynamic = "force-dynamic";

/** The owner changes a member's role. */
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
