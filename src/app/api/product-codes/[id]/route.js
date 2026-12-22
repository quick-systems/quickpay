import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { assertGuildManager, canSeeUnsoldCodes } from "@/lib/guilds";

export async function DELETE(request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  const { id } = await params;
  const code = await prisma.productCode.findUnique({
    where: { id },
    select: { id: true, saleId: true, product: { select: { guildId: true } } },
  });
  const guild = code ? await assertGuildManager(code.product.guildId, session.user.id) : null;
  // Only someone who can see the unsold codes can pick one to delete.
  if (!guild || !canSeeUnsoldCodes(guild, session.user.id)) return fail("Unknown code", 404);
  if (code.saleId) return fail("This code was already sold and is kept with the order", 409);

  const removed = await prisma.productCode.deleteMany({
    where: { id, saleId: null, OR: [{ reservedUntil: null }, { reservedUntil: { lt: new Date() } }] },
  });
  if (removed.count === 0) return fail("Someone is checking out with this code right now. Try again in a few minutes.", 409);

  return ok({ deleted: true });
}
