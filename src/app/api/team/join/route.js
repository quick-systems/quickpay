import { cookies } from "next/headers";

import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { getSession } from "@/lib/session";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { PLAN_FIELDS } from "@/lib/plan-features";
import { WORKSPACE_COOKIE, hashInviteToken, inviteProblem, looksLikeInviteToken, recordTeamEvent, seatState } from "@/lib/team";

export const dynamic = "force-dynamic";

const PROBLEMS = {
  unknown: "This invitation link is not valid",
  revoked: "This invitation was revoked",
  used: "This invitation was already used",
  expired: "This invitation has expired. Ask for a new one.",
  own: "You cannot join your own team",
  username: "This invitation is for a different Discord account",
  seats: "The team has no free seat on its plan. Ask the owner to make room.",
  member: "You are already on this team",
};

/** A signed-in user accepts an invitation. The invitation is used up in the same transaction that adds them. */
export async function POST(request) {
  const session = await getSession();
  const userId = session?.user?.id;
  if (!userId) return fail("Not signed in", 401);
  const limit = await rateLimit(`team-join:${userId}`, { limit: 10, windowMs: 10 * 60_000 });
  if (!limit.ok) return tooManyRequests(limit.retryAfter);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }
  if (!looksLikeInviteToken(body?.token)) return fail(PROBLEMS.unknown, 404);

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, discordUsername: true, deletedAt: true } });
  if (!user || user.deletedAt) return fail("Not signed in", 401);

  let outcome;
  try {
    outcome = await prisma.$transaction(async (tx) => {
    const invite = await tx.teamInvite.findUnique({ where: { tokenHash: hashInviteToken(body.token) } });
    const problem = inviteProblem(invite, user);
    if (problem) return { problem };
    const seller = await tx.user.findUnique({ where: { id: invite.sellerId }, select: { deletedAt: true, ...PLAN_FIELDS } });
    if (!seller || seller.deletedAt) return { problem: "unknown" };
    const existing = await tx.teamMember.findUnique({ where: { sellerId_userId: { sellerId: invite.sellerId, userId } }, select: { id: true } });
    if (existing) return { problem: "member" };
    const team = await tx.teamMember.findMany({ where: { sellerId: invite.sellerId }, select: { id: true, createdAt: true } });
    if (team.length >= seatState(team, seller).limit) return { problem: "seats" };
    // Claim the invitation first: of two people racing with one link, only one gets past this.
    const claimed = await tx.teamInvite.updateMany({
      where: { id: invite.id, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
      data: { acceptedAt: new Date(), acceptedById: userId, discordUsername: null },
    });
    if (!claimed.count) return { problem: "used" };
    const member = await tx.teamMember.create({
      data: { sellerId: invite.sellerId, userId, role: invite.role, invitedById: invite.createdById },
      select: { id: true, sellerId: true, role: true },
    });
    return { member };
    });
  } catch (error) {
    // The same person accepting twice at once: the unique (team, user) pair stops the second.
    if (error?.code === "P2002") outcome = { problem: "member" };
    else throw error;
  }

  if (outcome.problem) return fail(PROBLEMS[outcome.problem] ?? PROBLEMS.unknown, outcome.problem === "unknown" ? 404 : 409);
  await recordTeamEvent(prisma, { sellerId: outcome.member.sellerId, actorId: userId, action: "member.joined", targetUserId: userId, detail: { role: outcome.member.role } });
  (await cookies()).set(WORKSPACE_COOKIE, outcome.member.sellerId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 180,
  });
  return ok({ joined: true, sellerId: outcome.member.sellerId });
}
