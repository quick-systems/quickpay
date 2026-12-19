import { apiOwner, apiWorkspace } from "@/lib/workspace";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { normaliseOrigin, returnAddress } from "@/lib/origin";
import { webhookTarget } from "@/lib/deliver-webhook";
import { isLocale } from "@/lib/locales";
import { websiteName } from "@/lib/website-name";
import { getStripe, isStripeConfigured } from "@/lib/stripe";
import { expireWebsiteCheckouts } from "@/lib/website-checkouts";

const CLOSED = Symbol("closed");

async function ownedWebsite(id, userId) {
  return prisma.website.findFirst({ where: { id, ownerId: userId }, select: { id: true, domain: true } });
}

export async function PATCH(request, { params }) {
  const workspace = await apiWorkspace("websites.manage");
  if (workspace.response) return workspace.response;

  const { id } = await params;
  const current = await ownedWebsite(id, workspace.sellerId);
  if (!current) return fail("Unknown website", 404);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }

  const data = {};

  if ("webhookUrl" in (body || {})) {
    const raw = body.webhookUrl?.trim();
    if (!raw) {
      data.webhookUrl = null;
    } else {
      const target = webhookTarget(raw);
      if (!target) return fail("Enter a valid https webhook URL");
      data.webhookUrl = target.toString();
    }
  }

  if ("domain" in (body || {})) {
    const origin = normaliseOrigin(body.domain);
    if (!origin) return fail("Enter a valid website URL, for example https://shop.example.com");
    const clash = await prisma.website.findUnique({ where: { domain: origin }, select: { id: true } });
    if (clash && clash.id !== id) return fail("This website is already registered", 409);
    data.domain = origin;
  }

  if ("redirectUrl" in (body || {})) {
    const redirect = returnAddress(body.redirectUrl, data.domain ?? normaliseOrigin(current.domain));
    if (redirect.error) return fail(redirect.error);
    data.redirectUrl = redirect.value;
  }

  if ("name" in (body || {})) {
    const name = websiteName(body.name);
    if (name.error) return fail(name.error);
    data.name = name.value;
  }

  if ("locale" in (body || {})) {
    if (!isLocale(body.locale)) return fail("Unsupported language");
    data.locale = body.locale;
  }

  if (Object.keys(data).length === 0) return fail("Nothing to update");

  const userId = workspace.sellerId;
  const website = await prisma.$transaction(async (tx) => {
    const live = await tx.user.updateMany({
      where: { id: userId, deletedAt: null, deletionRequestedAt: null },
      data: { updatedAt: new Date() },
    });
    if (live.count === 0) return CLOSED;
    const updated = await tx.website.updateMany({ where: { id, ownerId: userId }, data });
    if (updated.count === 0) return null;
    return tx.website.findUnique({
      where: { id },
      select: { id: true, name: true, domain: true, redirectUrl: true, webhookUrl: true, locale: true },
    });
  });
  if (website === CLOSED) return fail("This account is being deleted", 409);
  if (!website) return fail("Unknown website", 404);

  return ok({ website });
}

const PAYING = "Someone is paying on this website right now. Try again in a few minutes.";

export async function DELETE(request, { params }) {
  const workspace = await apiOwner();
  if (workspace.response) return workspace.response;

  const { id } = await params;
  const website = await prisma.website.findFirst({
    where: { id, ownerId: workspace.sellerId },
    select: { id: true, subscribed: true, subscriptionId: true, owner: { select: { stripeAccountId: true } } },
  });
  if (!website) return fail("Unknown website", 404);
  if (website.subscribed && website.subscriptionId) {
    return fail("This website still has an active subscription. Cancel it before deleting the website.", 409);
  }

  const account = website.owner?.stripeAccountId;
  if (account && isStripeConfigured()) {
    let checkouts;
    try {
      checkouts = await expireWebsiteCheckouts(getStripe(), account, { websiteId: id });
    } catch (error) {
      console.error("could not close the website's open checkouts:", error?.message || error);
      return fail("Could not check this website's open checkouts on Stripe. Try again in a moment.", 502);
    }
    if (checkouts.open > 0) return fail(PAYING, 409);
  }

  const deleted = await prisma.website.deleteMany({ where: { id, ownerId: workspace.sellerId } });
  if (deleted.count === 0) return fail("Unknown website", 404);

  return ok({ deleted: true });
}
