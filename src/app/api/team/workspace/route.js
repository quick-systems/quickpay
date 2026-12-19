import { cookies } from "next/headers";

import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { getSession } from "@/lib/session";
import { WORKSPACE_COOKIE, resolveWorkspace } from "@/lib/team";

export const dynamic = "force-dynamic";

/** Switches the dashboard between the user's own account and a team they are on. */
export async function POST(request) {
  const session = await getSession();
  const userId = session?.user?.id;
  if (!userId) return fail("Not signed in", 401);
  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }
  const store = await cookies();
  const requested = typeof body?.sellerId === "string" && body.sellerId && body.sellerId !== userId ? body.sellerId : null;
  if (!requested) {
    store.delete(WORKSPACE_COOKIE);
    return ok({ own: true });
  }
  const workspace = await resolveWorkspace(prisma, userId, requested);
  if (workspace.own) {
    store.delete(WORKSPACE_COOKIE);
    return fail(workspace.paused ? "Your seat on this team is paused until the owner's plan has room for it" : "You are not on that team", 403);
  }
  store.set(WORKSPACE_COOKIE, workspace.sellerId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 180,
  });
  return ok({ own: false, sellerId: workspace.sellerId, role: workspace.role });
}
