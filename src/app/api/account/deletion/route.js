import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { getStripe, isStripeConfigured } from "@/lib/stripe";
import { finishGithubRevoke, prepareGithubRevoke } from "@/lib/github-revoke";
import {
  confirmationPhrase,
  deletionBlockers,
  detachStripeAccount,
  discordAccountsFor,
  discordApps,
  executeDeletion,
  recentLogin,
  recordDeletionFailure,
  refreshSubscriptionStatus,
  revokeDiscordTokens,
} from "@/lib/account-deletion";

export const dynamic = "force-dynamic";

const VIA = "quickpay";
const REAUTH = "Sign in again with Discord to confirm it is you, then delete within 10 minutes.";
const BLOCKED = "Resolve the items below before deleting your account.";

async function signedInUser() {
  const session = await getSession();
  if (!session?.user?.id) return null;
  return prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, email: true, discordUsername: true, stripeAccountId: true, deletedAt: true },
  });
}

export async function GET() {
  const user = await signedInUser();
  if (!user || user.deletedAt) return fail("Not signed in", 401);
  if (isStripeConfigured()) await refreshSubscriptionStatus(user.id, getStripe());
  return ok({ blockers: await deletionBlockers(user.id), phrase: confirmationPhrase(user) });
}

export async function POST(request) {
  const user = await signedInUser();
  if (!user || user.deletedAt) return fail("Not signed in", 401);

  const limit = await rateLimit(`account-deletion:${user.id}`, { limit: 10, windowMs: 10 * 60_000, failClosed: true });
  if (!limit.ok) return tooManyRequests(limit.retryAfter);

  let body = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }

  const phrase = confirmationPhrase(user);
  if (typeof body?.confirm !== "string" || body.confirm !== phrase) {
    return fail(`Type ${phrase} to confirm`, 422);
  }

  if (!(await recentLogin(request, user.id))) {
    return Response.json({ error: true, reauth: true, message: REAUTH }, { status: 403 });
  }

  if (isStripeConfigured()) await refreshSubscriptionStatus(user.id, getStripe());
  const blockers = await deletionBlockers(user.id);
  if (blockers.length) return Response.json({ error: true, message: BLOCKED, blockers }, { status: 409 });

  let discord = null;
  try {
    discord = await revokeDiscordTokens(await discordAccountsFor(user.id), discordApps());
  } catch (error) {
    discord = { at: new Date().toISOString(), results: [{ status: "failed", reason: String(error?.name || "error").slice(0, 60) }] };
  }

  const githubRevoke = await prepareGithubRevoke(prisma, user.id);

  let result;
  try {
    result = await executeDeletion(user.id, VIA, discord);
  } catch (error) {
    console.error("account deletion failed:", error?.message || error);
    await recordDeletionFailure(user.id, VIA, error, discord);
    return fail("Your account could not be deleted. Nothing was removed, please try again.", 500);
  }

  if (result?.status === "blocked") {
    return Response.json({ error: true, message: BLOCKED, blockers: result.blockers ?? [] }, { status: 409 });
  }
  if (result?.status === "ok" || result?.status === "already_deleted") {
    const github = await finishGithubRevoke(githubRevoke);
    const stripe = result.status === "ok" && isStripeConfigured()
      ? await detachStripeAccount(user.stripeAccountId, getStripe())
      : "none";
    return ok({ deleted: true, status: result.status, discord: discord?.results ?? [], stripe, github });
  }
  return fail("Not signed in", 401);
}
