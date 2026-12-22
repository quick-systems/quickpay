import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { apiOwner } from "@/lib/workspace";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { apiKeyName, apiScopes } from "@/lib/api-keys";
import { createApiKey, keyUsage, listApiKeys } from "@/lib/api-key-admin";

export const dynamic = "force-dynamic";

/** The owner's API keys (never their hashes) and requests per day. */
export async function GET() {
  const owner = await apiOwner();
  if (owner.response) return owner.response;
  const [keys, usage] = await Promise.all([listApiKeys(prisma, { sellerId: owner.sellerId }), keyUsage(prisma, { sellerId: owner.sellerId })]);
  return ok({ keys, usage });
}

/** Makes an API key. The key itself is in this answer only; quickpay keeps its hash. */
export async function POST(request) {
  const owner = await apiOwner();
  if (owner.response) return owner.response;
  const limit = await rateLimit(`api-key-create:${owner.sellerId}`, { limit: 20, windowMs: 60 * 60_000 });
  if (!limit.ok) return tooManyRequests(limit.retryAfter);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }
  const name = apiKeyName(body?.name);
  if (name.error) return fail(name.error);
  const scopes = apiScopes(body?.scopes);
  if (scopes.error) return fail(scopes.error);

  const created = await createApiKey(prisma, { sellerId: owner.sellerId, createdById: owner.userId, name: name.value, scopes: scopes.value });
  if (created.closed) return fail("This account is being deleted", 409);
  if (created.refused) {
    const { message, code, upgrade, limit: max, used } = created.refused;
    return Response.json({ error: true, message, code, upgrade, limit: max ?? null, used: used ?? null }, { status: 403 });
  }
  return ok({ key: created.key, secret: created.secret }, { status: 201 });
}
