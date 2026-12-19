import { prisma } from "@/lib/prisma";
import { deletionWarnings as subscriptionWarnings, exportExtras, extraDeletionBlockers } from "@/lib/account-extras";
import { quickpayExportExtras } from "@/lib/account-extras-quickpay";

export const DISCORD_REVOKE_URL = "https://discord.com/api/oauth2/token/revoke";
const SESSION_COOKIES = ["__Secure-next-auth.session-token", "next-auth.session-token"];
const REVOKE_TIMEOUT_MS = 5000;

export const confirmationPhrase = (user) => `DELETE ${user?.discordUsername || user?.email || ""}`.trim();

export function sessionTokenFrom(request) {
  const header = request?.headers?.get?.("cookie") || "";
  const cookies = new Map();
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 1) continue;
    const name = part.slice(0, index).trim();
    if (!cookies.has(name)) cookies.set(name, part.slice(index + 1).trim());
  }
  for (const name of SESSION_COOKIES) {
    const value = cookies.get(name);
    if (value) {
      try {
        return decodeURIComponent(value);
      } catch {
        return value;
      }
    }
  }
  return null;
}

export async function recentLogin(request, userId) {
  const sessionToken = sessionTokenFrom(request);
  if (!sessionToken || !userId) return false;
  const rows = await prisma.$queryRaw`
    SELECT ("createdAt" > now() - interval '10 minutes' AND "createdAt" <= now() + interval '1 minute') AS "recent"
    FROM "quicksystems"."sessions"
    WHERE "sessionToken" = ${sessionToken} AND "userId" = ${userId}`;
  return rows?.[0]?.recent === true;
}

const ENDED_SUBSCRIPTION = new Set(["canceled", "incomplete_expired"]);

export async function refreshSubscriptionStatus(userId, stripe) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { stripeSubscriptionId: true, stripeCustomerId: true, deletedAt: true },
    });
    if (!user || user.deletedAt || !stripe) return;
    if (user.stripeSubscriptionId) {
      const sub = await stripe.subscriptions.retrieve(user.stripeSubscriptionId);
      if (!sub?.id || typeof sub.status !== "string") return;
      await prisma.user.updateMany({
        where: { id: userId, stripeSubscriptionId: sub.id, deletedAt: null },
        data: { stripeSubscriptionStatus: sub.status.slice(0, 64) },
      });
      if (!ENDED_SUBSCRIPTION.has(sub.status)) return;
    }
    if (!user.stripeCustomerId) return;
    const list = await stripe.subscriptions.list({ customer: user.stripeCustomerId, status: "all", limit: 100 });
    const live = (list?.data ?? []).find(
      (sub) =>
        typeof sub?.id === "string" &&
        typeof sub.status === "string" &&
        !ENDED_SUBSCRIPTION.has(sub.status) &&
        (!sub.metadata?.userId || sub.metadata.userId === userId)
    );
    if (!live) return;
    await prisma.user.updateMany({
      where: { id: userId, stripeSubscriptionId: user.stripeSubscriptionId ?? null, deletedAt: null },
      data: { stripeSubscriptionId: live.id, stripeSubscriptionStatus: live.status.slice(0, 64) },
    });
  } catch (error) {
    console.error("could not refresh the subscription status:", error?.message || error);
  }
}

export async function deletionBlockers(userId) {
  const rows = await prisma.$queryRaw`SELECT "quicksystems"."account_deletion_blockers"(${userId}) AS "blockers"`;
  return [...(rows?.[0]?.blockers ?? []), ...(await extraDeletionBlockers(prisma, userId))];
}

export async function deletionWarnings(userId) {
  return subscriptionWarnings(prisma, userId);
}

export async function executeDeletion(userId, via, discordRevoked) {
  const discord = JSON.stringify(discordRevoked ?? null);
  const rows = await prisma.$queryRaw`SELECT "quicksystems"."account_deletion_execute"(${userId}, ${via}, ${discord}::jsonb) AS "result"`;
  return rows?.[0]?.result ?? null;
}

export async function recordDeletionFailure(userId, via, error, discordRevoked) {
  const message = String(error?.message || error || "unknown error").slice(0, 500);
  const discord = JSON.stringify(discordRevoked ?? null);
  try {
    await prisma.$queryRaw`SELECT "quicksystems"."account_deletion_record_failure"(${userId}, ${via}, ${message}, ${discord}::jsonb) AS "id"`;
  } catch (recordError) {
    console.error("could not record the failed account deletion:", recordError?.message || recordError);
  }
}

export async function recordDiscordRevocation(deletionId, discordRevoked) {
  const discord = JSON.stringify(discordRevoked ?? null);
  try {
    await prisma.$queryRaw`UPDATE "quicksystems"."account_deletions" SET "discordRevoked" = ${discord}::jsonb WHERE "id" = ${deletionId} RETURNING "id"`;
  } catch (recordError) {
    console.error("could not record the Discord token revocation:", recordError?.message || recordError);
  }
}

export async function exportAccountData(userId) {
  const rows = await prisma.$queryRaw`SELECT "quicksystems"."account_data_export"(${userId}) AS "data"`;
  const data = rows?.[0]?.data ?? null;
  return data ? { ...data, ...(await exportExtras(prisma, userId)), ...(await quickpayExportExtras(prisma, userId)) } : null;
}

export const issuingApp = (scope) => (/(^|\s)guilds(\s|$)/.test(String(scope || "")) ? "quickpay" : "quickshop");

export function discordApps(env = process.env) {
  return {
    quickpay: { clientId: env.DISCORD_CLIENT_ID, clientSecret: env.DISCORD_CLIENT_SECRET },
    quickshop: { clientId: env.QUICKSHOP_DISCORD_CLIENT_ID, clientSecret: env.QUICKSHOP_DISCORD_CLIENT_SECRET },
  };
}

export async function discordAccountsFor(userId) {
  return prisma.account.findMany({
    where: { userId, provider: "discord" },
    select: { access_token: true, refresh_token: true, scope: true },
  });
}

async function revokeOne(account, apps, fetchImpl) {
  const app = issuingApp(account.scope);
  const token = account.refresh_token || account.access_token;
  if (!token) return { app, status: "no_token" };
  const credentials = apps?.[app];
  if (!credentials?.clientId || !credentials?.clientSecret) return { app, status: "skipped", reason: "missing_credentials" };

  try {
    const response = await fetchImpl(DISCORD_REVOKE_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${btoa(`${credentials.clientId}:${credentials.clientSecret}`)}`,
      },
      body: new URLSearchParams({
        token,
        token_type_hint: account.refresh_token ? "refresh_token" : "access_token",
      }).toString(),
      signal: AbortSignal.timeout(REVOKE_TIMEOUT_MS),
    });
    return response.ok ? { app, status: "revoked" } : { app, status: "failed", httpStatus: response.status };
  } catch (error) {
    return { app, status: "failed", reason: String(error?.name || "network_error").slice(0, 60) };
  }
}

export async function revokeDiscordTokens(accounts, apps, fetchImpl = fetch) {
  const results = [];
  for (const account of accounts ?? []) {
    results.push(await revokeOne(account, apps, fetchImpl));
  }
  return { at: new Date().toISOString(), results };
}

export async function detachStripeAccount(stripeAccountId, stripe) {
  if (!stripeAccountId || !stripe) return "none";
  try {
    await stripe.accounts.update(stripeAccountId, { metadata: { quickpay_user: "", quickshop_user: "" } });
    return "cleared";
  } catch (error) {
    console.error("could not clear the Stripe account metadata:", error?.message || error);
    return "failed";
  }
}
