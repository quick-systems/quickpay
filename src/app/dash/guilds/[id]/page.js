import Link from "next/link";
import { redirect } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { getManageableGuilds, botInviteUrl, guildIconUrl } from "@/lib/discord";
import { getBaseUrl } from "@/lib/stripe";
import { guildSellerState, payoutPermissions, transferIsLive } from "@/lib/guilds";
import { rolesForPicker } from "@/lib/roles";
import { codeStock, LIMIT_EXCEEDED, OUT_OF_CODES } from "@/lib/product-codes";
import { PRODUCT_SELECT, serialiseProduct } from "@/lib/product-input";
import { isWaitingForCode, MAX_DELIVERY_ATTEMPTS } from "@/lib/deliveries";
import { canSeePayoutEvents, payoutEventsFor } from "@/lib/payout-events";
import GuildWorkspace from "@/components/dash/guild/GuildWorkspace";
import { GuildAvatar } from "@/components/dash/GuildCard";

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
  const user = await requireUser();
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
    const inviteUrl = botInviteUrl(id, `${getBaseUrl()}/dash/guilds/added`);

    return (
      <div className="mx-auto flex max-w-lg flex-col gap-4">
        <Link
          href="/dash"
          className="inline-flex w-fit items-center gap-1.5 rounded font-mono text-xs tracking-[0.2em] text-[#b66dff] outline-none transition-colors duration-200 hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]/50"
        >
          <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M10 3 5 8l5 5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          SERVERS
        </Link>
        <div className="qp-dash-enter rounded-2xl border border-white/10 bg-[#0d0a12] p-8 text-center sm:p-10">
          <div className="flex justify-center">
            <GuildAvatar name={discordGuild.name} icon={icon} size="lg" />
          </div>
          <h1 className="mt-5 break-words text-2xl font-black text-white">{discordGuild.name}</h1>
          <p className="mx-auto mt-3 max-w-sm text-sm font-medium text-white/55">
            The bot is not in this server yet. Adding it takes a few seconds on Discord and brings you straight back here
            to set up products.
          </p>
          <a
            href={inviteUrl}
            className="mt-8 inline-flex rounded-xl bg-[#611aa8] px-6 py-3 text-sm font-bold text-white outline-none duration-200 hover:bg-[#7a2bcc] focus-visible:ring-2 focus-visible:ring-[#b66dff]/60"
          >
            Add the bot to {discordGuild.name}
          </a>
        </div>
      </div>
    );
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
      owner: { select: { id: true, name: true, image: true, stripeAccountId: true, deletedAt: true, deletionRequestedAt: true } },
      products: { orderBy: { createdAt: "asc" }, select: PRODUCT_SELECT },
      discountCodes: {
        orderBy: { createdAt: "desc" },
        select: { id: true, code: true, percentOff: true, maxUses: true, usedCount: true, active: true },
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

  const [sellerState, payoutEvents, stock, sales, totals, soldCounts] = await Promise.all([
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
      }}
      revenue={totals.map((row) => ({
        currency: row.currency,
        amount: Number(row._sum.amount ?? 0),
        count: row._count._all,
      }))}
      products={products}
      roles={roles}
      orders={orders}
      codes={guild.discountCodes}
      region={{ locale: guild.locale ?? "en", currency: guild.currency ?? "PLN" }}
      notifications={{
        notifyOnSale: guild.notifyOnSale ?? true,
        webhookUrl: guild.webhookUrl ?? "",
        notifications: guild.notifications ?? null,
      }}
    />
  );
}
