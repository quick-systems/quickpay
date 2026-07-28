import crypto from "crypto";

import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { normaliseOrigin } from "@/lib/origin";

export async function GET() {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  const websites = await prisma.website.findMany({
    where: { ownerId: session.user.id },
    orderBy: { domain: "asc" },
    select: { id: true, domain: true, redirectUrl: true, _count: { select: { buttons: true } } },
  });

  return ok({ websites });
}

export async function POST(request) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }

  // Full origin: protocol + host + optional port, so http and non-standard ports
  // (e.g. http://localhost:3000) work and buyers return to the exact origin.
  const domain = normaliseOrigin(body?.domain);
  if (!domain) return fail("Enter a valid website URL, for example https://shop.example.com");

  const existing = await prisma.website.findUnique({ where: { domain }, select: { ownerId: true } });
  if (existing) {
    return fail(
      existing.ownerId === session.user.id
        ? "You have already added this website"
        : "This website is already registered",
      409
    );
  }

  const website = await prisma.website.create({
    data: {
      ownerId: session.user.id,
      domain,
      redirectUrl: body?.redirectUrl || null,
      webhookSecret: `whsec_${crypto.randomBytes(24).toString("hex")}`,
    },
    select: { id: true, domain: true },
  });

  return ok({ website }, { status: 201 });
}
