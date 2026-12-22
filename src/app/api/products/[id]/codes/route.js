import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { assertGuildManager, canSeeUnsoldCodes } from "@/lib/guilds";
import { codeStock, parseCodes, fulfilWaitingSales, MAX_CODES_PER_UPLOAD, MAX_CODE_LENGTH } from "@/lib/product-codes";

async function authorise(id) {
  const session = await getSession();
  if (!session?.user?.id) return { error: fail("Not signed in", 401) };

  const product = await prisma.guildProduct.findUnique({ where: { id }, select: { id: true, guildId: true } });
  const guild = product ? await assertGuildManager(product.guildId, session.user.id) : null;
  if (!guild) return { error: fail("Unknown product", 404) };
  return { product, guild, userId: session.user.id };
}

const mask = (code) => (code.length <= 6 ? "•".repeat(code.length) : `${code.slice(0, 3)}${"•".repeat(Math.min(8, code.length - 6))}${code.slice(-3)}`);

export async function GET(request, { params }) {
  const { id } = await params;
  const { error, guild, userId } = await authorise(id);
  if (error) return error;
  const canSeeCodes = canSeeUnsoldCodes(guild, userId);

  const [stock, unsold, sold] = await Promise.all([
    codeStock([id]),
    canSeeCodes
      ? prisma.productCode.findMany({
          where: { productId: id, saleId: null },
          orderBy: { createdAt: "asc" },
          take: 500,
          select: { id: true, code: true, reservedUntil: true, createdAt: true },
        })
      : [],
    prisma.productCode.findMany({
      where: { productId: id, saleId: { not: null } },
      orderBy: { soldAt: "desc" },
      take: 50,
      select: { id: true, code: true, soldAt: true, saleId: true },
    }),
  ]);

  const now = Date.now();
  return ok({
    stock: stock.get(id),
    canSeeCodes,
    unsold: unsold.map((c) => ({
      id: c.id,
      code: c.code,
      reserved: Boolean(c.reservedUntil && c.reservedUntil.getTime() > now),
      createdAt: c.createdAt.toISOString(),
    })),
    sold: sold.map((c) => ({ id: c.id, code: mask(c.code), soldAt: c.soldAt?.toISOString() ?? null, saleId: c.saleId })),
  });
}

export async function POST(request, { params }) {
  const { id } = await params;
  const { error } = await authorise(id);
  if (error) return error;

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }

  const { codes, tooLong } = parseCodes(body?.codes);
  if (codes.length === 0) {
    return fail(tooLong ? `Codes can be at most ${MAX_CODE_LENGTH} characters` : "Paste at least one code");
  }
  if (codes.length > MAX_CODES_PER_UPLOAD) return fail(`Add at most ${MAX_CODES_PER_UPLOAD} codes at a time`);

  const created = await prisma.productCode.createMany({
    data: codes.map((code) => ({ productId: id, code })),
    skipDuplicates: true,
  });

  const fulfilled = await fulfilWaitingSales(id);

  return ok({
    added: created.count,
    fulfilled,
    duplicates: codes.length - created.count,
    skippedTooLong: tooLong,
    stock: (await codeStock([id])).get(id),
  });
}
