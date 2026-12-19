import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { apiOwner } from "@/lib/workspace";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { siteUrl } from "@/lib/product-pages";
import { PLAN_FIELDS, quickpayLimits } from "@/lib/plan-features";
import { INVITE_DAYS, MAX_OPEN_INVITES, inviteUsername, isTeamRole, newInviteToken, recordTeamEvent } from "@/lib/team";

export const dynamic = "force-dynamic";

/** The owner creates a single-use invitation. The link is shown once; only its hash is stored. */
export async function POST(request) {
  const owner = await apiOwner();
  if (owner.response) return owner.response;
  const limit = await rateLimit(`team-invite:${owner.sellerId}`, { limit: 20, windowMs: 60 * 60_000 });
  if (!limit.ok) return tooManyRequests(limit.retryAfter);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }
  if (!isTeamRole(body?.role)) return fail("Choose a role");
  const username = inviteUsername(body?.discordUsername);
  if (username.error) return fail(username.error);

  const now = new Date();
  const [seller, members, open] = await Promise.all([
    prisma.user.findUnique({ where: { id: owner.sellerId }, select: { deletedAt: true, deletionRequestedAt: true, discordUsername: true, ...PLAN_FIELDS } }),
    prisma.teamMember.count({ where: { sellerId: owner.sellerId } }),
    prisma.teamInvite.count({ where: { sellerId: owner.sellerId, acceptedAt: null, revokedAt: null, expiresAt: { gt: now } } }),
  ]);
  if (!seller || seller.deletedAt || seller.deletionRequestedAt) return fail("This account is being deleted", 409);
  const seats = quickpayLimits(seller).teamMembers;
  if (seats === 0) return fail("Team access comes with the Pro and Network plans", 402);
  if (members + open >= seats) return fail("Every seat on your plan is taken or invited. Remove someone or revoke an invitation first.", 409);
  if (open >= MAX_OPEN_INVITES) return fail("Too many open invitations. Revoke one first.", 409);
  if (username.value && username.value === String(seller.discordUsername ?? "").toLowerCase()) return fail("That is your own Discord account");

  const { token, tokenHash } = newInviteToken();
  const invite = await prisma.teamInvite.create({
    data: {
      sellerId: owner.sellerId,
      role: body.role,
      tokenHash,
      discordUsername: username.value,
      createdById: owner.userId,
      expiresAt: new Date(now.getTime() + INVITE_DAYS * 86_400_000),
    },
    select: { id: true, role: true, discordUsername: true, expiresAt: true },
  });
  await recordTeamEvent(prisma, { sellerId: owner.sellerId, actorId: owner.userId, action: "invite.created", detail: { inviteId: invite.id, role: invite.role } });
  return ok({ invite, url: `${siteUrl()}/dash/team/join/${token}` });
}
