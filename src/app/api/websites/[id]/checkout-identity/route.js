import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { apiWorkspace } from "@/lib/workspace";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { PLAN_FIELDS, quickpayLimits } from "@/lib/plan-features";
import { identityInput } from "@/lib/checkout-identity";

export const dynamic = "force-dynamic";

/** Saves a website's checkout name, logo, icon and note. Clearing them is allowed on every plan. */
export async function PUT(request, { params }) {
  const workspace = await apiWorkspace("websites.manage");
  if (workspace.response) return workspace.response;
  const limit = await rateLimit(`checkout-identity:${workspace.sellerId}`, { limit: 30, windowMs: 60_000 });
  if (!limit.ok) return tooManyRequests(limit.retryAfter);
  const { id } = await params;
  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }
  const input = identityInput(body);
  if (input.error) return Response.json({ error: true, message: input.error, errors: input.errors }, { status: 400 });

  const website = await prisma.website.findFirst({
    where: { id: String(id), ownerId: workspace.sellerId, owner: { deletedAt: null, deletionRequestedAt: null } },
    select: { id: true, owner: { select: PLAN_FIELDS } },
  });
  if (!website) return fail("Unknown website", 404);
  const setting = Object.values(input.data).some(Boolean);
  if (setting && !quickpayLimits(website.owner).checkoutIdentity) return fail("A checkout name, logo and note per website come with the Pro and Network plans", 402);

  const saved = await prisma.website.update({
    where: { id: website.id },
    data: input.data,
    select: { checkoutDisplayName: true, checkoutLogoUrl: true, checkoutIconUrl: true, checkoutMessage: true },
  });
  return ok({ identity: saved });
}
