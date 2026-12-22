import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { apiOwner } from "@/lib/workspace";
import { revokeApiKey } from "@/lib/api-key-admin";

export const dynamic = "force-dynamic";

/** Revokes a key at once. The row stays, so its usage remains visible. */
export async function DELETE(_request, { params }) {
  const owner = await apiOwner();
  if (owner.response) return owner.response;
  const { keyId } = await params;
  const result = await revokeApiKey(prisma, { sellerId: owner.sellerId, keyId: String(keyId) });
  if (result.missing) return fail("Unknown API key", 404);
  return ok({ revoked: true });
}
