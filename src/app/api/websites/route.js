import crypto from "crypto";

import { getSession } from "@/lib/session";
import { apiOwner } from "@/lib/workspace";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { normaliseOrigin, returnAddress } from "@/lib/origin";
import { legalGate, SELLER_DOCUMENTS } from "@/lib/legal";
import { websiteName } from "@/lib/website-name";
import { linkOnlyDomain } from "@/lib/product-pages";
import { sealSecret } from "@/lib/stored-secret";
import { newDomainToken, takeDomain, verifiedFromStart } from "@/lib/domain-verification";
import { reserveSlot, slotRefused } from "@/lib/plan-usage";

const CLOSED = Symbol("closed");
const TAKEN = Symbol("taken");

export async function GET() {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  const websites = await prisma.website.findMany({
    where: { ownerId: session.user.id },
    orderBy: { domain: "asc" },
    select: { id: true, name: true, domain: true, redirectUrl: true, linkOnly: true, _count: { select: { buttons: true } } },
  });

  return ok({ websites });
}

export async function POST(request) {
  // New websites belong to the account owner, so they are not created from inside a team workspace.
  const owner = await apiOwner();
  if (owner.response) return owner.response;
  const session = { user: { id: owner.userId } };

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }

  const linkOnly = body?.linkOnly === true;
  const domain = linkOnly ? linkOnlyDomain(crypto.randomBytes(8).toString("hex")) : normaliseOrigin(body?.domain);
  if (!domain) return fail("Enter a valid website URL, for example https://shop.example.com");
  const redirect = linkOnly ? { value: null } : returnAddress(body?.redirectUrl, domain);
  if (redirect.error) return fail(redirect.error);
  const name = websiteName(body?.name);
  if (name.error) return fail(name.error);
  if (linkOnly && !name.value) return fail("Give your shop a name");

  const userId = session.user.id;
  const gate = await legalGate(userId, SELLER_DOCUMENTS);
  if (gate) return gate;

  let refused = null;
  const website = await prisma.$transaction(async (tx) => {
    // Locks the seller's row, so two requests cannot both take the plan's last website slot. Websites added
    // before a limit applied are kept; only one more is refused.
    const mine = await tx.website.findUnique({ where: { domain }, select: { ownerId: true } });
    if (mine?.ownerId === userId) return null;
    const slot = await reserveSlot(tx, userId, "websites");
    if (!slot.ok) {
      if (slot.closed) return CLOSED;
      refused = slot;
      return null;
    }
    const claim = await takeDomain(tx, domain, userId);
    if (claim !== "free") return claim === "own" ? null : TAKEN;
    // A product-pages-only shop has no domain of its own to prove; any other site verifies it before its buttons sell.
    const created = await tx.website.create({
      data: {
        ownerId: userId,
        domain,
        name: name.value,
        redirectUrl: redirect.value,
        linkOnly,
        domainToken: newDomainToken(),
        domainClaimedAt: new Date(),
        domainVerifiedAt: verifiedFromStart(domain, linkOnly) ? new Date() : null,
      },
      select: { id: true, name: true, domain: true, linkOnly: true },
    });
    // The signing secret is sealed to its row, so it is written once the row has its id, in the same transaction.
    const secret = `whsec_${crypto.randomBytes(24).toString("hex")}`;
    await tx.website.update({
      where: { id: created.id },
      data: { webhookSecret: sealSecret("websiteWebhookSecret", created.id, secret) },
      select: { id: true },
    });
    return created;
  });
  if (refused) return slotRefused(refused);
  if (website === CLOSED) return fail("This account is being deleted", 409);
  if (website === TAKEN) return fail("This website is already registered", 409);
  if (!website) return fail("You have already added this website", 409);

  return ok({ website }, { status: 201 });
}
