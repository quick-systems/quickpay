import { prisma } from "@/lib/prisma";

const ATTEMPTS = 6;
export const MAX_CODE_LENGTH = 500;
export const MAX_CODES_PER_UPLOAD = 1000;
export const OUT_OF_CODES = "Out of codes: add more codes to this product, then retry delivery.";
export const CODE_PENDING = "Assigning a code to this order.";
export const LIMIT_EXCEEDED = "Over the per-buyer limit: refund this order, or send it anyway.";

const freeWhere = (productId, now = new Date()) => ({
  productId,
  saleId: null,
  OR: [{ reservedUntil: null }, { reservedUntil: { lt: now } }],
});

export async function reserveCode(productId, holder, until, db = prisma) {
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const now = new Date();
    const candidate = await db.productCode.findFirst({
      where: freeWhere(productId, now),
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true },
    });
    if (!candidate) return null;

    const taken = await db.productCode.updateMany({
      where: { id: candidate.id, ...freeWhere(productId, now) },
      data: { reservedBy: holder, reservedUntil: until },
    });
    if (taken.count === 1) return candidate.id;
  }
  return null;
}

export async function releaseCode(holder, db = prisma) {
  if (!holder) return;
  await db.productCode.updateMany({
    where: { reservedBy: holder, saleId: null },
    data: { reservedBy: null, reservedUntil: null },
  });
}

async function bind(codeId, saleId, where) {
  const bound = await prisma.productCode.updateMany({
    where: { id: codeId, saleId: null, ...where },
    data: { saleId, soldAt: new Date(), reservedBy: null, reservedUntil: null },
  });
  if (bound.count !== 1) return null;
  const code = await prisma.productCode.findUnique({ where: { id: codeId }, select: { code: true } });
  return code?.code ?? null;
}

export async function claimCodeForSale({ saleId, productId, reservedCodeId, holder }) {
  const existing = await prisma.productCode.findUnique({ where: { saleId }, select: { code: true } });
  if (existing) return existing.code;

  if (reservedCodeId) {
    const free = freeWhere(productId, new Date()).OR;
    const code = await bind(reservedCodeId, saleId, {
      productId,
      OR: holder ? [{ reservedBy: holder }, ...free] : free,
    });
    if (code) return code;
  }

  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const now = new Date();
    const free = freeWhere(productId, now).OR;
    const available = { productId, OR: holder ? [{ reservedBy: holder }, ...free] : free };
    const candidate = await prisma.productCode.findFirst({
      where: { ...available, saleId: null },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true },
    });
    if (!candidate) return null;
    const code = await bind(candidate.id, saleId, available);
    if (code) return code;
  }
  return null;
}

export async function codeStock(productIds) {
  if (!productIds.length) return new Map();
  const now = new Date();
  const [free, held, sold] = await Promise.all([
    prisma.productCode.groupBy({
      by: ["productId"],
      where: { productId: { in: productIds }, saleId: null },
      _count: { _all: true },
    }),
    prisma.productCode.groupBy({
      by: ["productId"],
      where: { productId: { in: productIds }, saleId: null, reservedUntil: { gte: now } },
      _count: { _all: true },
    }),
    prisma.productCode.groupBy({
      by: ["productId"],
      where: { productId: { in: productIds }, saleId: { not: null } },
      _count: { _all: true },
    }),
  ]);

  const count = (rows, id) => rows.find((row) => row.productId === id)?._count._all ?? 0;
  return new Map(
    productIds.map((id) => {
      const unsold = count(free, id);
      const reserved = count(held, id);
      return [id, { available: Math.max(0, unsold - reserved), reserved, sold: count(sold, id) }];
    })
  );
}

export function parseCodes(input) {
  const raw = Array.isArray(input) ? input : String(input ?? "").split(/\r?\n/);
  const seen = new Set();
  const codes = [];
  let tooLong = 0;
  for (const line of raw) {
    const code = String(line).trim();
    if (!code) continue;
    if (code.length > MAX_CODE_LENGTH) {
      tooLong += 1;
      continue;
    }
    if (seen.has(code)) continue;
    seen.add(code);
    codes.push(code);
  }
  return { codes, tooLong };
}

export async function fulfilWaitingSales(productId) {
  const waiting = await prisma.sale.findMany({
    where: {
      productId,
      delivered: false,
      deliveryCode: null,
      deliveryError: OUT_OF_CODES,
      refundedAt: null,
      OR: [{ disputeId: null }, { disputeClosedAt: { not: null }, disputeOutcome: { in: ["won", "other"] } }],
    },
    orderBy: { createdAt: "asc" },
    take: 200,
    select: { id: true },
  });

  let fulfilled = 0;
  for (const sale of waiting) {
    const code = await claimCodeForSale({ saleId: sale.id, productId });
    if (!code) break;
    await prisma.sale.update({
      where: { id: sale.id },
      data: { deliveryCode: code, deliveryError: null, deliveryAttempts: 0, delivered: false, nextAttemptAt: new Date() },
    });
    fulfilled += 1;
  }
  return fulfilled;
}
