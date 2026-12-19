import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { apiOwner } from "@/lib/workspace";
import { recordTeamEvent } from "@/lib/team";

export const dynamic = "force-dynamic";

/** The owner revokes an invitation that was not used yet. */
export async function DELETE(_request, { params }) {
  const owner = await apiOwner();
  if (owner.response) return owner.response;
  const { id } = await params;
  const revoked = await prisma.teamInvite.updateMany({
    where: { id: String(id), sellerId: owner.sellerId, acceptedAt: null, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (!revoked.count) return fail("Unknown invitation", 404);
  await recordTeamEvent(prisma, { sellerId: owner.sellerId, actorId: owner.userId, action: "invite.revoked", detail: { inviteId: String(id) } });
  return ok({ revoked: true });
}
