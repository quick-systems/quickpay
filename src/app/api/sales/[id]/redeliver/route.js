import { apiWorkspace, can } from "@/lib/workspace";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { claimCodeForSale, OUT_OF_CODES } from "@/lib/product-codes";
import { disputeLost, disputeOpen, notDisputedWhere, roleHasEnded } from "@/lib/deliveries";
import { assertGuildManager } from "@/lib/guilds";
import { rateLimit } from "@/lib/rate-limit";

const TOO_FAST = "You are sending orders again too quickly. Wait a few minutes and try again.";

async function throttled(userId, sale) {
  const limits = [
    [`redeliver:user:${userId}`, 20, 60_000],
    [`redeliver:guild:${sale.guildId}`, 60, 60 * 60_000],
    [`redeliver:sale:${sale.id}`, 3, 10 * 60_000],
    [`redeliver:sale-day:${sale.id}`, 6, 24 * 60 * 60_000],
  ];
  for (const [key, limit, windowMs] of limits) {
    const result = await rateLimit(key, { limit, windowMs, failClosed: true });
    if (!result.ok) return true;
  }
  return false;
}

const NEEDS_CODES =
  "Add codes to this product first. Paid orders waiting for a code are delivered automatically once you do.";

const RESEND_NEEDS_CODES = "Add codes to this product first, then send this order again.";
const FORMER_PAYEE =
  "This server's payments now go to another account, so its codes are theirs. Ask them or a server manager to send this order.";
const NO_PAYEE = "This server has no payout account right now, so only a server manager can take a new code for this order.";

export async function POST(request, { params }) {
  const workspace = await apiWorkspace(null);
  if (workspace.response) return workspace.response;

  const { id } = await params;
  const sale = await prisma.sale.findFirst({
    where: { id: String(id), source: "GUILD" },
    select: {
      id: true,
      guildId: true,
      sellerId: true,
      delivered: true,
      refundedAt: true,
      discordUserId: true,
      deliveryCode: true,
      deliveryMessage: true,
      productId: true,
      grantRoleId: true,
      roleExpiresAt: true,
      roleRemovedAt: true,
      disputeId: true,
      disputeClosedAt: true,
      disputeOutcome: true,
    },
  });
  if (!sale?.guildId) return fail("Unknown sale", 404);
  // The seller's own team (with redelivery in its role) or a manager of the Discord server.
  const sellersTeam = sale.sellerId === workspace.sellerId && can(workspace.role, "sales.redeliver");
  const manager = sellersTeam ? null : await assertGuildManager(sale.guildId, workspace.userId);
  if (!sellersTeam && !manager) {
    return fail("Unknown sale", 404);
  }
  if (sale.refundedAt) return fail("Refunded sales are not delivered", 409);
  if (disputeLost(sale)) return fail("The buyer won a dispute over this order, so it is not delivered.", 409);
  if (disputeOpen(sale)) return fail("This payment is disputed. The order is held until the dispute closes.", 409);
  if (await throttled(workspace.userId, sale)) return fail(TOO_FAST, 429);
  if (!sale.discordUserId) return fail("This sale has no Discord buyer to deliver to", 422);

  let code = sale.deliveryCode;
  if (!code && sale.productId) {
    const product = await prisma.guildProduct.findUnique({
      where: { id: sale.productId },
      select: { useCodes: true },
    });
    if (product?.useCodes) {
      // The code stock belongs to whoever is paid for the server now. An account that was paid for this sale earlier
      // may still send what the order already holds, but only the current payee or a server manager takes a new code.
      if (!manager) {
        const guild = await prisma.guild.findUnique({ where: { id: sale.guildId }, select: { ownerId: true } });
        if (guild?.ownerId !== sale.sellerId && !(await assertGuildManager(sale.guildId, workspace.userId))) {
          return fail(guild?.ownerId ? FORMER_PAYEE : NO_PAYEE, 403);
        }
      }
      try {
        code = await claimCodeForSale({ saleId: sale.id, productId: sale.productId });
      } catch (error) {
        console.error("could not claim a code for redelivery:", error);
        return fail("This order is being updated right now. Reload and try again.", 409);
      }
      if (!code) {
        if (sale.delivered) return fail(RESEND_NEEDS_CODES, 409);
        await prisma.sale.updateMany({
          where: { id: sale.id, deliveryCode: null, delivered: false },
          data: { deliveryError: OUT_OF_CODES },
        });
        return fail(NEEDS_CODES, 409);
      }
    }
  }

  const roleEnded = Boolean(sale.grantRoleId) && roleHasEnded(sale);
  if (sale.delivered && (!sale.grantRoleId || roleEnded) && !code && !sale.deliveryMessage) {
    return fail("The role from this order has ended, so there is nothing left to send again.", 409);
  }

  const queued = await prisma.sale.updateMany({
    where: { id: sale.id, refundedAt: null, AND: [notDisputedWhere()] },
    data: {
      delivered: false,
      deliveryAttempts: 0,
      deliveryError: null,
      nextAttemptAt: new Date(),
      ...(code && !sale.deliveryCode ? { deliveryCode: code } : {}),
    },
  });
  if (!queued.count) return fail("This order changed just now. Reload and try again.", 409);

  return ok({ queued: true, roleEnded });
}
