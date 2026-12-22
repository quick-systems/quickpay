import { apiWorkspace } from "@/lib/workspace";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { checkDomainRecord, domainVerified, newDomainToken, verificationRecord } from "@/lib/domain-verification";

export const dynamic = "force-dynamic";

const SELECT = { id: true, domain: true, linkOnly: true, domainToken: true, domainVerifiedAt: true };

// The website's own row, with a token: a website from before verification existed gets one the first time it is asked.
async function ownedWebsite(id, sellerId) {
  const website = await prisma.website.findFirst({ where: { id, ownerId: sellerId }, select: SELECT });
  if (!website || website.domainToken) return website;
  const token = newDomainToken();
  await prisma.website.updateMany({ where: { id, domainToken: null }, data: { domainToken: token } });
  return prisma.website.findFirst({ where: { id, ownerId: sellerId }, select: SELECT });
}

const view = (website) => ({
  verified: domainVerified(website),
  verifiedAt: website.domainVerifiedAt?.toISOString?.() ?? null,
  record: website.linkOnly ? null : verificationRecord(website.domain, website.domainToken),
});

/** The TXT record to add and whether the domain is verified. */
export async function GET(request, { params }) {
  const workspace = await apiWorkspace("websites.manage");
  if (workspace.response) return workspace.response;
  const { id } = await params;
  const website = await ownedWebsite(id, workspace.sellerId);
  if (!website) return fail("Unknown website", 404);
  return ok(view(website));
}

/**
 * Looks the record up now. A match marks the domain verified (again, when DNS changed and it is checked anew); a
 * failed check never takes away a verification the website already has, so a DNS hiccup cannot stop its sales.
 */
export async function POST(request, { params }) {
  const workspace = await apiWorkspace("websites.manage");
  if (workspace.response) return workspace.response;
  const { id } = await params;
  const website = await ownedWebsite(id, workspace.sellerId);
  if (!website) return fail("Unknown website", 404);
  if (website.linkOnly) return ok(view(website));

  const limit = await rateLimit(`domain-verify:${id}`, { limit: 10, windowMs: 10 * 60_000 });
  if (!limit.ok) return tooManyRequests(limit.retryAfter);

  const check = await checkDomainRecord(website.domain, website.domainToken);
  if (!check.ok) return ok({ ...view(website), checked: false, reason: check.reason });

  // Only while the domain and token are still the ones checked: a domain changed meanwhile is not marked verified.
  await prisma.website.updateMany({
    where: { id, ownerId: workspace.sellerId, domain: website.domain, domainToken: website.domainToken },
    data: { domainVerifiedAt: new Date() },
  });
  const updated = await prisma.website.findFirst({ where: { id, ownerId: workspace.sellerId }, select: SELECT });
  return ok({ ...view(updated), checked: true });
}
