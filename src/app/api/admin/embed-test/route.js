import { ok, fail } from "@/lib/api";
import { adminAudit } from "@/lib/admin-auth";
import { adminUser, startEmbedTest } from "@/lib/embed-test";
import { tooManyRequests } from "@/lib/rate-limit";
import { sameOrigin } from "@/lib/same-origin";

export const dynamic = "force-dynamic";

export async function POST(request) {
  if (!sameOrigin(request)) return fail("Cross-site request blocked", 403);
  const who = await adminUser();
  if (who.status === 404) return fail("Not found", 404);
  if (who.status) return fail("Sign in to quickpay with your own account first", 401);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }

  const result = await startEmbedTest(who.user.id, body);
  adminAudit("embed_test_started", { session: who.session, actor: who.user.id, website: typeof body?.websiteId === "string" ? body.websiteId : undefined, status: result.status ?? 200 });
  if (result.status === 429) return tooManyRequests(result.retryAfter);
  if (result.status) return fail(result.message, result.status);
  return ok({ token: result.token, expiresInMs: result.expiresInMs });
}
