import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { sameOrigin } from "@/lib/same-origin";
import { rateLimit } from "@/lib/rate-limit";
import { ACCEPTANCE_DOCUMENTS, currentVersion } from "@/content/legal-v2";
import { describeDocument, legalPublished, recordAcceptances } from "@/lib/legal";

const MAX_VERSION_LENGTH = 32;

function parseDocuments(body) {
  const entries = Array.isArray(body?.documents) ? body.documents : null;
  if (!entries || entries.length === 0 || entries.length > ACCEPTANCE_DOCUMENTS.length) return { error: "Choose the documents to accept." };
  const ids = [];
  const stale = [];
  for (const entry of entries) {
    const id = typeof entry?.id === "string" ? entry.id : "";
    const version = typeof entry?.version === "string" ? entry.version : "";
    if (!ACCEPTANCE_DOCUMENTS.includes(id)) return { error: "Unknown document." };
    if (!version || version.length > MAX_VERSION_LENGTH) return { error: "Unknown document version." };
    if (ids.includes(id)) return { error: "Each document can be accepted once." };
    if (version !== currentVersion(id)) stale.push(id);
    ids.push(id);
  }
  return { ids, stale };
}

export async function POST(request) {
  if (!legalPublished()) return fail("Not found", 404);
  if (!sameOrigin(request)) return fail("Cross-site request blocked", 403);

  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);
  const userId = session.user.id;

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, deletedAt: true } });
  if (!user || user.deletedAt) return fail("Not signed in", 401);

  const limit = await rateLimit(`legal:accept:user:${userId}`, { limit: 20, windowMs: 60 * 60_000, failClosed: true });
  if (!limit.ok) return fail("Too many requests. Try again later.", 429);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }

  const parsed = parseDocuments(body);
  if (parsed.error) return fail(parsed.error);
  if (parsed.stale.length) {
    return Response.json(
      {
        error: true,
        message: "A newer version of these documents is available. Read it and accept again.",
        code: "legal_version_changed",
        documents: parsed.stale.map(describeDocument),
      },
      { status: 409 }
    );
  }

  await recordAcceptances(userId, parsed.ids);
  return ok({ accepted: parsed.ids.map((id) => ({ id, version: currentVersion(id) })) });
}
