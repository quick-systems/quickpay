import { ok, fail } from "@/lib/api";
import { adminAudit } from "@/lib/admin-auth";
import { adminUser } from "@/lib/embed-test";
import { findSellers, parseGrant, savePlanGrant } from "@/lib/plan-grants";
import { sameOrigin } from "@/lib/same-origin";

export const dynamic = "force-dynamic";

async function admin(request) {
  if (!sameOrigin(request)) return { error: fail("Cross-site request blocked", 403) };
  const who = await adminUser();
  if (who.status === 404) return { error: fail("Not found", 404) };
  if (who.status) return { error: fail("Sign in to quickpay with your own account first", 401) };
  return { actorId: who.user.id, session: who.session };
}

async function readBody(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export async function GET(request) {
  const { error } = await admin(request);
  if (error) return error;
  const sellers = await findSellers(new URL(request.url).searchParams.get("q"));
  return ok({ sellers });
}

export async function POST(request) {
  const { error, actorId, session } = await admin(request);
  if (error) return error;
  const body = await readBody(request);
  if (!body) return fail("Body must be JSON");
  const parsed = parseGrant(body);
  if (parsed.error) return fail(parsed.error);
  const result = await savePlanGrant({ actorId, userId: body.userId, grant: parsed.grant });
  adminAudit("plan_grant_saved", { session, actor: actorId, target: String(body.userId ?? ""), plan: parsed.grant?.plan, status: result.status ?? 200 });
  if (result.status) return fail(result.message, result.status);
  return ok({ seller: result.seller });
}

export async function DELETE(request) {
  const { error, actorId, session } = await admin(request);
  if (error) return error;
  const body = await readBody(request);
  if (!body) return fail("Body must be JSON");
  const result = await savePlanGrant({ actorId, userId: body.userId, grant: null });
  adminAudit("plan_grant_removed", { session, actor: actorId, target: String(body.userId ?? ""), status: result.status ?? 200 });
  if (result.status) return fail(result.message, result.status);
  return ok({ seller: result.seller });
}
