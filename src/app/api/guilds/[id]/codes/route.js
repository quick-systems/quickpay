import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { assertGuildManager } from "@/lib/guilds";

/** Lists a guild's discount codes. */
export async function GET(request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  const { id } = await params;
  if (!(await assertGuildManager(id, session.user.id))) return fail("Unknown server", 404);

  const codes = await prisma.discountCode.findMany({
    where: { guildId: id },
    orderBy: { createdAt: "desc" },
    select: { id: true, code: true, percentOff: true, maxUses: true, usedCount: true, active: true },
  });

  return ok({ codes });
}

/** Creates a discount code. Body: { code, percentOff, maxUses? }. */
export async function POST(request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  const { id } = await params;
  if (!(await assertGuildManager(id, session.user.id))) return fail("Unknown server", 404);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }

  // Codes are case-insensitive at redemption, so store them uppercased.
  const code = typeof body?.code === "string" ? body.code.trim().toUpperCase() : "";
  if (!code || !/^[A-Z0-9_-]{2,32}$/.test(code)) {
    return fail("Code must be 2-32 letters, numbers, - or _");
  }

  const percentOff = Math.round(Number(body?.percentOff));
  if (!Number.isFinite(percentOff) || percentOff < 1 || percentOff > 100) {
    return fail("Discount must be between 1 and 100 percent");
  }

  let maxUses = null;
  if (body?.maxUses !== undefined && body?.maxUses !== null && body?.maxUses !== "") {
    maxUses = Math.round(Number(body.maxUses));
    if (!Number.isFinite(maxUses) || maxUses < 1) return fail("Max uses must be a positive number");
  }

  const existing = await prisma.discountCode.findFirst({
    where: { guildId: id, code },
    select: { id: true },
  });
  if (existing) return fail("That code already exists");

  const created = await prisma.discountCode.create({
    data: { guildId: id, code, percentOff, maxUses },
    select: { id: true, code: true, percentOff: true, maxUses: true, usedCount: true, active: true },
  });

  return ok({ code: created }, { status: 201 });
}
