import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { normaliseOrigin, returnAddress } from "@/lib/origin";
import { webhookTarget } from "@/lib/deliver-webhook";
import { isLocale } from "@/lib/locales";

const CLOSED = Symbol("closed");

async function ownedWebsite(id, userId) {
  return prisma.website.findFirst({ where: { id, ownerId: userId }, select: { id: true, domain: true } });
}

export async function PATCH(request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  const { id } = await params;
  const current = await ownedWebsite(id, session.user.id);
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

  if ("locale" in (body || {})) {
    if (!isLocale(body.locale)) return fail("Unsupported language");
    data.locale = body.locale;
  }

  if (Object.keys(data).length === 0) return fail("Nothing to update");

  const userId = session.user.id;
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
      select: { id: true, domain: true, redirectUrl: true, webhookUrl: true, locale: true },
    });
  });
  if (website === CLOSED) return fail("This account is being deleted", 409);
  if (!website) return fail("Unknown website", 404);

  return ok({ website });
}

export async function DELETE(request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  const { id } = await params;
  if (!(await ownedWebsite(id, session.user.id))) return fail("Unknown website", 404);

  await prisma.website.delete({ where: { id } });

  return ok({ deleted: true });
}
