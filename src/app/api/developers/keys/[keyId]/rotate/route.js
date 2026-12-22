import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { apiOwner } from "@/lib/workspace";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { rotateApiKey } from "@/lib/api-key-admin";

export const dynamic = "force-dynamic";

/**
 * Replaces a key with a new one with the same name and scopes. With overlap (the default) the old key keeps working
 * for 24 hours; without it, it stops now. The new key is in this answer only.
 */
export async function POST(request, { params }) {
  const owner = await apiOwner();
  if (owner.response) return owner.response;
  const limit = await rateLimit(`api-key-create:${owner.sellerId}`, { limit: 20, windowMs: 60 * 60_000 });
  if (!limit.ok) return tooManyRequests(limit.retryAfter);

  let body = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const { keyId } = await params;
  const result = await rotateApiKey(prisma, { sellerId: owner.sellerId, createdById: owner.userId, keyId: String(keyId), overlap: body?.overlap !== false });
  if (result.closed) return fail("This account is being deleted", 409);
  if (result.missing) return fail("Unknown API key", 404);
  if (result.inactive) return fail("This API key no longer works, so there is nothing to rotate", 409);
  if (result.refused) {
    const { message, code, upgrade } = result.refused;
    return Response.json({ error: true, message, code, upgrade }, { status: 403 });
  }
  return ok({ key: result.key, secret: result.secret, previous: result.previous });
}
