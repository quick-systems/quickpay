import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { normaliseOrigin } from "@/lib/origin";

/** Loads a website only if the signed-in user owns it. */
async function ownedWebsite(id, userId) {
  return prisma.website.findFirst({ where: { id, ownerId: userId }, select: { id: true } });
}

export async function PATCH(request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  const { id } = await params;
  if (!(await ownedWebsite(id, session.user.id))) return fail("Unknown website", 404);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }

  const data = {};

  if ("redirectUrl" in (body || {})) {
    data.redirectUrl = body.redirectUrl?.trim() || null;
  }

  if ("webhookUrl" in (body || {})) {
    const raw = body.webhookUrl?.trim();
    if (!raw) {
      data.webhookUrl = null;
    } else {
      try {
        const u = new URL(raw);
        if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("bad protocol");
        data.webhookUrl = u.toString();
      } catch {
        return fail("Enter a valid http(s) webhook URL");
      }
    }
  }

  if ("domain" in (body || {})) {
    const origin = normaliseOrigin(body.domain);
    if (!origin) return fail("Enter a valid website URL, for example https://shop.example.com");
    const clash = await prisma.website.findUnique({ where: { domain: origin }, select: { id: true } });
    if (clash && clash.id !== id) return fail("This website is already registered", 409);
    data.domain = origin;
  }

  if (Object.keys(data).length === 0) return fail("Nothing to update");

  const website = await prisma.website.update({
    where: { id },
    data,
    select: { id: true, domain: true, redirectUrl: true, webhookUrl: true },
  });

  return ok({ website });
}

export async function DELETE(request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  const { id } = await params;
  if (!(await ownedWebsite(id, session.user.id))) return fail("Unknown website", 404);

  // Buttons cascade with the website, so embeds on the customer's site stop
  // working immediately rather than half-working.
  await prisma.website.delete({ where: { id } });

  return ok({ deleted: true });
}
