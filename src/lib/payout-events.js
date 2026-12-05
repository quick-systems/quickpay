import { prisma } from "@/lib/prisma";
import { enqueueNotices } from "@/lib/notices";

export const PAYOUT_EVENT_LIMIT = 20;

export const canSeePayoutEvents = (permissions) =>
  Boolean(permissions?.isFinancialOwner || permissions?.isDiscordOwner);

export async function recordPayoutChange(db, { guildId, action, actorId = null, fromUserId = null, toUserId = null }, notices = []) {
  await db.guildPayoutEvent.create({
    data: { guildId, action, actorId, fromUserId, toUserId },
  });
  await enqueueNotices(db, notices);
}

export async function payoutEventsFor(guildId, viewerId) {
  const events = await prisma.guildPayoutEvent.findMany({
    where: { guildId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: PAYOUT_EVENT_LIMIT,
    select: { id: true, action: true, actorId: true, fromUserId: true, toUserId: true, createdAt: true },
  });

  const ids = [...new Set(events.flatMap((event) => [event.actorId, event.fromUserId, event.toUserId]).filter(Boolean))];
  const users = ids.length
    ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })
    : [];
  const names = new Map(users.map((user) => [user.id, user.name || "Unnamed account"]));
  const person = (id) => (id ? { name: names.get(id) ?? "Deleted account", you: id === viewerId } : null);

  return events.map((event) => ({
    id: event.id,
    action: event.action,
    actor: person(event.actorId),
    from: person(event.fromUserId),
    to: person(event.toUserId),
    createdAt: new Date(event.createdAt).toISOString(),
  }));
}
