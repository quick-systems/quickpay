import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { assertGuildManager } from "@/lib/guilds";

/** Removes a guild product, once the caller is confirmed to manage its server. */
export async function DELETE(request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  const { id } = await params;

  const product = await prisma.guildProduct.findUnique({
    where: { id },
    select: { id: true, guildId: true },
  });
  if (!product) return fail("Unknown product", 404);

  if (!(await assertGuildManager(product.guildId, session.user.id))) {
    return fail("Unknown product", 404);
  }

  await prisma.guildProduct.delete({ where: { id } });
  return ok({ deleted: true });
}
