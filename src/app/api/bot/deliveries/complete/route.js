import { prisma } from "@/lib/prisma";
import { checkBotSecret } from "@/lib/bot-auth";
import {
  activeRoleSaleWhere,
  disputeLost,
  disputeOpen,
  isHeld,
  lockRoleStack,
  lockSale,
  notDisputedWhere,
  notHeldWhere,
  roleExpiryFor,
  roleGrantedFor,
} from "@/lib/deliveries";

export const dynamic = "force-dynamic";

const SALE_SELECT = {
  id: true,
  delivered: true,
  deliveredAt: true,
  guildId: true,
  discordUserId: true,
  grantRoleId: true,
  roleDurationDays: true,
  roleExpiresAt: true,
  roleRemovedAt: true,
  roleGranted: true,
  refundedAt: true,
  deliveryCode: true,
  deliveryError: true,
  disputeId: true,
  disputeClosedAt: true,
  disputeOutcome: true,
};

const HELD = {
  code: "This sale is not ready to deliver",
  changed: "This order changed just now. It is retried on the next poll.",
  disputed: "This payment is disputed. The order is held until the dispute closes.",
  dispute_lost: "The buyer won a dispute over this order, so it is not delivered.",
};

function verdict(row) {
  if (!row) return { missing: true };
  if (row.delivered) return { delivered: true };
  if (isHeld(row)) return { held: "code" };
  if (row.refundedAt) return { refunded: true };
  if (disputeLost(row)) return { held: "dispute_lost" };
  if (disputeOpen(row)) return { held: "disputed" };
  return null;
}

const unknownSale = () => Response.json({ error: true, message: "Unknown sale" }, { status: 404 });

async function held(reason, sale, now) {
  const disputed = reason === "disputed" || reason === "dispute_lost";
  const covered =
    disputed && sale.grantRoleId
      ? await prisma.sale.findFirst({ where: { ...activeRoleSaleWhere(sale, now), roleGranted: true }, select: { id: true } })
      : null;
  return Response.json(
    { error: true, held: true, reason, keep_role: Boolean(covered), message: HELD[reason] },
    { status: 409 }
  );
}

export async function POST(request) {
  if (!checkBotSecret(request)) {
    return Response.json({ error: true, message: "Unauthorized" }, { status: 401 });
  }

  let body = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const saleId = typeof body?.sale_id === "string" ? body.sale_id : null;
  if (!saleId) return Response.json({ error: true, message: "sale_id required" }, { status: 400 });

  const sale = await prisma.sale.findUnique({ where: { id: saleId }, select: SALE_SELECT });
  if (!sale) return unknownSale();

  const now = new Date();
  const alreadyHeld = body.role_already_held === true;
  let outcome = verdict(sale);

  if (!outcome) {
    const roleGranted = await roleGrantedFor(sale, alreadyHeld);
    outcome = await prisma.$transaction(async (tx) => {
      await lockRoleStack(tx, sale);
      await lockSale(tx, saleId);
      const fresh = await tx.sale.findUnique({ where: { id: saleId }, select: SALE_SELECT });
      const blocked = verdict(fresh);
      if (blocked) return blocked;
      const roleExpiresAt = fresh.roleExpiresAt ?? (await roleExpiryFor(fresh, now, tx));
      const updated = await tx.sale.updateMany({
        where: { id: saleId, delivered: false, refundedAt: null, AND: [notHeldWhere(), notDisputedWhere()] },
        data: {
          delivered: true,
          deliveredAt: now,
          deliveryError: null,
          nextAttemptAt: null,
          roleExpiresAt,
          roleGranted,
        },
      });
      if (updated.count) return { delivered: true };
      return verdict(await tx.sale.findUnique({ where: { id: saleId }, select: SALE_SELECT })) ?? { held: "changed" };
    });
  }

  if (outcome.missing) return unknownSale();
  if (outcome.refunded) return refunded(sale, now, alreadyHeld);
  if (outcome.held) return held(outcome.held, sale, now);

  const current = await prisma.sale.findUnique({ where: { id: saleId }, select: SALE_SELECT });
  if (current && (current.refundedAt || disputeLost(current))) {
    return Response.json({ error: false, refunded: true, role_expires_at: null });
  }
  if (current && disputeOpen(current)) {
    return Response.json({
      error: false,
      held: true,
      reason: "disputed",
      message: HELD.disputed,
      role_expires_at: current.roleExpiresAt ?? null,
    });
  }
  return Response.json({ error: false, role_expires_at: current?.roleExpiresAt ?? null });
}

async function refunded(sale, now, alreadyHeld) {
  const roleGranted = await roleGrantedFor(sale, alreadyHeld);
  await prisma.sale.updateMany({
    where: { id: sale.id, delivered: false, AND: [notDisputedWhere()] },
    data: {
      delivered: true,
      roleGranted,
      deliveredAt: now,
      deliveryError: null,
      nextAttemptAt: null,
      ...(sale.grantRoleId && !sale.roleRemovedAt ? { roleExpiresAt: now } : {}),
    },
  });
  return Response.json({ error: false, refunded: true, role_expires_at: null });
}
