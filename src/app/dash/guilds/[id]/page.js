import { redirect } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { requireOwnWorkspace } from "@/lib/workspace";
import { getManageableGuilds, botInviteUrl, guildIconUrl } from "@/lib/discord";
import { getBaseUrl } from "@/lib/stripe";
import { guildSellerState, payoutPermissions, transferIsLive } from "@/lib/guilds";
import { rolesForPicker } from "@/lib/roles";
import { codeStock, LIMIT_EXCEEDED, OUT_OF_CODES } from "@/lib/product-codes";
import { PRODUCT_SELECT, serialiseProduct } from "@/lib/product-input";
import { isWaitingForCode, MAX_DELIVERY_ATTEMPTS } from "@/lib/deliveries";
import { canSeePayoutEvents, payoutEventsFor } from "@/lib/payout-events";
import { guildSubscriptions } from "@/lib/role-subscription-manage";
import { subscriptionsStaying } from "@/lib/handover-subscriptions";
import GuildWorkspace from "@/components/dash/guild/GuildWorkspace";
import AddBotIntro from "@/components/dash/guild/AddBotIntro";
import { getT } from "@/lib/i18n-server";
import { openSecret } from "@/lib/stored-secret";
import { PLAN_FIELDS, featureCheck } from "@/lib/plan-features";
import { promotionsView } from "@/lib/setup-places";

export const dynamic = "force-dynamic";

function orderStatus(sale) {
  if (sale.refundedAt) return "refunded";
  if (sale.delivered) return "delivered";
  if (!sale.discordUserId) return "no_buyer";
  if (isWaitingForCode(sale)) return sale.deliveryError === OUT_OF_CODES ? "waiting_code" : "pending";
  if (!sale.deliveryCode && sale.deliveryError === LIMIT_EXCEEDED) return "over_limit";
  if (sale.deliveryAttempts >= MAX_DELIVERY_ATTEMPTS) return "failed";
  return sale.deliveryError ? "retrying" : "pending";
}

export default async function GuildPage({ params, searchParams }) {
  const user = await requireOwnWorkspace();
  const { id } = await params;
  const { tab } = await searchParams;

  const { guilds } = await getManageableGuilds(user.id);
  const discordGuild = guilds.find((guild) => guild.id === id);
  if (!discordGuild) redirect("/dash");

  const record = await prisma.guild.findUnique({
    where: { id },
    select: { id: true, botAdded: true, ownerId: true },
  });

  const icon = guildIconUrl(discordGuild);

  if (!record?.botAdded) {
    const inviteUrl = botInviteUrl(id, `${getBaseUrl()}/dash/guilds/added`, user.id);

    return <AddBotIntro guild={{ name: discordGuild.name, icon }} inviteUrl={inviteUrl} t={await getT()} />;
  }

  const guild = await prisma.guild.findUnique({
    where: { id },
    select: {
      id: true,
      locale: true,
      currency: true,
      notifyOnSale: true,
      webhookUrl: true,
      notifications: true,
      roles: true,
      botRolePosition: true,
      rolesSyncedAt: true,
      ownerId: true,
      pendingOwnerId: true,
      pendingOwnerAt: true,
      owner: { select: { id: true, name: true, image: true, stripeAccountId: true, deletedAt: true, deletionRequestedAt: true, ...PLAN_FIELDS } },
      products: { orderBy: { createdAt: "asc" }, select: PRODUCT_SELECT },
      discountCodes: {
        orderBy: { createdAt: "desc" },
        select: { id: true, code: true, kind: true, percentOff: true, amountOff: true, currency: true, startsAt: true, expiresAt: true, productIds: true, maxUses: true, usedCount: true, active: true },
      },
    },
  });

  const permissions = payoutPermissions(
    { ...guild, isDiscordOwner: discordGuild.owner === true },
    user.id
  );
  const isOwner = permissions.isFinancialOwner;
  const pending =
    transferIsLive(guild) && (isOwner || permissions.canAccept)
      ? await prisma.user.findUnique({ where: { id: guild.pendingOwnerId }, select: { name: true, image: true } })
      : null;

  const handover = permissions.isFinancialOwner || permissions.canClaim || permissions.canAccept;
  const [sellerState, payoutEvents, stock, sales, totals, soldCounts, subscriptions, staying] = await Promise.all([
    guildSellerState(guild.owner),
    canSeePayoutEvents(permissions) ? payoutEventsFor(id, user.id) : null,
    codeStock(guild.products.filter((p) => p.useCodes).map((p) => p.id)),
    prisma.sale.findMany({
      where: { guildId: id, source: "GUILD" },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        itemName: true,
        amount: true,
        currency: true,
        customerEmail: true,
        discordUserId: true,
        productId: true,
        sellerId: true,
        delivered: true,
        deliveredAt: true,
        deliveryCode: true,
        deliveryError: true,
        deliveryAttempts: true,
        deliveryMessage: true,
        grantRoleId: true,
        roleExpiresAt: true,
        roleRemovedAt: true,
        refundedAt: true,
        createdAt: true,
        roleSubscriptionId: true,
      },
    }),
    prisma.sale.groupBy({
      by: ["currency"],
      where: { guildId: id, source: "GUILD", refundedAt: null },
      _sum: { amount: true },
      _count: { _all: true },
    }),
    prisma.sale.groupBy({
      by: ["productId"],
      where: {
        guildId: id,
        source: "GUILD",
        refundedAt: null,
        productId: { in: guild.products.map((p) => p.id) },
      },
      _count: { _all: true },
    }),
    guildSubscriptions(id, user.id),
    handover ? subscriptionsStaying(id, guild.ownerId) : [],
  ]);

  const sold = new Map(soldCounts.map((row) => [row.productId, row._count._all]));

  const roles = rolesForPicker(guild);
  const roleNames = Object.fromEntries((Array.isArray(guild.roles) ? guild.roles : []).map((r) => [r.id, r]));

  const products = guild.products.map((product) => {
    return {
      ...serialiseProduct(product),
      stock: product.useCodes ? stock.get(product.id) ?? { available: 0, reserved: 0, sold: 0 } : null,
      sold: sold.get(product.id) ?? 0,
      role: product.grantRoleId ? roleNames[product.grantRoleId] ?? null : null,
    };
  });

  const orders = sales.map((sale) => ({
    id: sale.id,
    canRefund: sale.sellerId === user.id,
    product: sale.itemName,
    amount: Number(sale.amount),
    currency: sale.currency,
    email: sale.sellerId === user.id ? sale.customerEmail : null,
    discordUserId: sale.discordUserId,
    status: orderStatus(sale),
    error: sale.deliveryError,
    code: sale.deliveryCode,
    hasMessage: Boolean(sale.deliveryMessage),
    role: sale.grantRoleId ? roleNames[sale.grantRoleId]?.name ?? sale.grantRoleId : null,
    roleExpiresAt: sale.roleExpiresAt?.toISOString() ?? null,
    roleRemoved: Boolean(sale.roleRemovedAt),
    subscription: Boolean(sale.roleSubscriptionId),
    createdAt: sale.createdAt.toISOString(),
    deliveredAt: sale.deliveredAt?.toISOString() ?? null,
  }));

  return (
    <GuildWorkspace
      initialTab={typeof tab === "string" ? tab : "products"}
      guild={{
        id,
        name: discordGuild.name,
        icon,
        rolesSynced: Boolean(guild.rolesSyncedAt),
      }}
      payments={{
        state: sellerState,
        isOwner,
        isDiscordOwner: permissions.isDiscordOwner,
        canClaim: permissions.canClaim,
        canAccept: permissions.canAccept,
        owner: guild.owner ? { name: guild.owner.name, image: guild.owner.image } : null,
        pendingTo: pending ? { name: pending.name, image: pending.image } : null,
        pendingExpiresAt:
          pending && guild.pendingOwnerAt
            ? new Date(guild.pendingOwnerAt.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString()
            : null,
        youHaveStripe: Boolean(user.stripeAccountId),
        events: payoutEvents,
        staying,
      }}
      revenue={totals.map((row) => ({
        currency: row.currency,
        amount: Number(row._sum.amount ?? 0),
        count: row._count._all,
      }))}
      products={products}
      roles={roles}
      orders={orders}
      codes={guild.discountCodes.map((code) => ({
        ...code,
        amountOff: code.amountOff === null ? null : Number(code.amountOff),
        startsAt: code.startsAt ? code.startsAt.toISOString() : null,
        expiresAt: code.expiresAt ? code.expiresAt.toISOString() : null,
      }))}
      promotions={promotionsView(guild.owner)}
      automations={featureCheck(guild.owner, "automations").allowed}
      subscriptions={subscriptions}
      region={{ locale: guild.locale ?? "en", currency: guild.currency ?? "PLN" }}
      notifications={{
        notifyOnSale: guild.notifyOnSale ?? true,
        webhookUrl: openSecret("guildWebhookUrl", id, guild.webhookUrl) ?? "",
        notifications: guild.notifications ?? null,
      }}
    />
  );
}
