import { prisma } from "@/lib/prisma";
import { getManageableGuilds } from "@/lib/discord";
import { getAccountStatus } from "@/lib/stripe-connect";
import { isStripeConfigured } from "@/lib/stripe";

export const TRANSFER_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export async function checkGuildManager(guildId, userId, { fresh = false } = {}) {
  const { guilds, unavailable } = await getManageableGuilds(userId, { fresh });
  if (unavailable) return { guild: null, unavailable: true };
  return { guild: await managedGuild(guildId, guilds), unavailable: false };
}

export async function assertGuildManager(guildId, userId, { fresh = false } = {}) {
  const { guilds } = await getManageableGuilds(userId, { fresh });
  return managedGuild(guildId, guilds);
}

async function managedGuild(guildId, guilds) {
  const guild = guilds.find((candidate) => candidate.id === guildId);
  if (!guild) return null;

  const record = await prisma.guild.findUnique({
    where: { id: guildId },
    select: { id: true, botAdded: true, ownerId: true, pendingOwnerId: true, pendingOwnerAt: true },
  });

  return record?.botAdded
    ? {
        id: guildId,
        name: guild.name,
        ownerId: record.ownerId,
        pendingOwnerId: record.pendingOwnerId,
        pendingOwnerAt: record.pendingOwnerAt,
        isDiscordOwner: guild.owner === true,
      }
    : null;
}

export async function financialGuild(guildId, userId) {
  if (!guildId || !userId) return null;
  const record = await prisma.guild.findUnique({
    where: { id: guildId },
    select: { id: true, name: true, botAdded: true, ownerId: true, pendingOwnerId: true, pendingOwnerAt: true },
  });
  if (!record?.botAdded || record.ownerId !== userId) return null;
  return record;
}

export function transferIsLive(guild, now = Date.now()) {
  if (!guild?.pendingOwnerId || !guild.pendingOwnerAt) return false;
  return new Date(guild.pendingOwnerAt).getTime() > now - TRANSFER_TTL_MS;
}

export function payoutPermissions(guild, userId) {
  const isFinancialOwner = Boolean(guild?.ownerId) && guild.ownerId === userId;
  const isDiscordOwner = guild?.isDiscordOwner === true;
  const offeredToYou = Boolean(guild?.ownerId) && transferIsLive(guild) && guild.pendingOwnerId === userId;
  return {
    isFinancialOwner,
    isDiscordOwner,
    canClaim: isDiscordOwner && !isFinancialOwner,
    canTransfer: isFinancialOwner,
    canAccept: offeredToYou && !isFinancialOwner,
    canRefund: isFinancialOwner,
  };
}

const statusCache = new Map();
const STATUS_TTL_MS = 60_000;

export async function chargesEnabled(stripeAccountId) {
  if (!stripeAccountId) return false;
  if (!isStripeConfigured()) return false;

  const cached = statusCache.get(stripeAccountId);
  if (cached && cached.at > Date.now() - STATUS_TTL_MS) return cached.value;

  try {
    const status = await getAccountStatus(stripeAccountId);
    statusCache.set(stripeAccountId, { value: status.chargesEnabled, at: Date.now() });
    return status.chargesEnabled;
  } catch (error) {
    console.error("stripe account check failed:", error?.message || error);
    return true;
  }
}

export async function guildSellerState(owner) {
  if (!owner || owner.deletedAt || owner.deletionRequestedAt) return "no_owner";
  if (!owner.stripeAccountId) return "no_stripe";
  return (await chargesEnabled(owner.stripeAccountId)) ? "ready" : "stripe_incomplete";
}

export async function freshChargesEnabled(stripeAccountId) {
  if (!stripeAccountId || !isStripeConfigured()) return false;
  try {
    const status = await getAccountStatus(stripeAccountId);
    statusCache.set(stripeAccountId, { value: status.chargesEnabled, at: Date.now() });
    return status.chargesEnabled === true;
  } catch (error) {
    console.error("stripe account check failed:", error?.message || error);
    return false;
  }
}
