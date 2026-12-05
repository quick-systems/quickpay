import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { assertGuildManager } from "@/lib/guilds";

export async function DELETE(request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  const { id } = await params;

  const code = await prisma.discountCode.findUnique({
    where: { id },
    select: { id: true, guildId: true },
  });
  if (!code) return fail("Unknown code", 404);

  if (!(await assertGuildManager(code.guildId, session.user.id))) {
    return fail("Unknown code", 404);
  }

  await prisma.discountCode.delete({ where: { id } });
  return ok({ deleted: true });
}

export async function PATCH(request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  const { id } = await params;
  const code = await prisma.discountCode.findUnique({
    where: { id },
    select: { id: true, guildId: true, usedCount: true },
  });
  if (!code || !(await assertGuildManager(code.guildId, session.user.id))) {
    return fail("Unknown code", 404);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }

  const data = {};
  if (typeof body?.active === "boolean") data.active = body.active;

  if (body?.percentOff !== undefined) {
    const percentOff = Math.round(Number(body.percentOff));
    if (!Number.isFinite(percentOff) || percentOff < 1 || percentOff > 100) {
      return fail("Discount must be between 1 and 100 percent");
    }
    data.percentOff = percentOff;
  }

  if (body?.maxUses !== undefined) {
    if (body.maxUses === null || body.maxUses === "") {
      data.maxUses = null;
    } else {
      const maxUses = Math.round(Number(body.maxUses));
      if (!Number.isFinite(maxUses) || maxUses < 1) return fail("Max uses must be a positive number");
      if (maxUses < code.usedCount) return fail(`This code was already used ${code.usedCount} times`);
      data.maxUses = maxUses;
    }
  }

  if (Object.keys(data).length === 0) return fail("Nothing to update");

  const updated = await prisma.discountCode.update({
    where: { id },
    data,
    select: { id: true, code: true, percentOff: true, maxUses: true, usedCount: true, active: true },
  });
  return ok({ code: updated });
}
