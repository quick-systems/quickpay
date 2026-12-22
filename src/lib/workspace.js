import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { fail } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { getSession, requireUser } from "@/lib/session";
import { can, permissionsOf, recordTeamEvent, resolveWorkspace, WORKSPACE_COOKIE } from "@/lib/team";

// Every check passes the whole workspace to can(): a member's effective permissions (their own set on Network,
// otherwise the role's) decide, never the role name alone.

// Routes take these from here, so a route needs one module for everything about the workspace.
export { can, recordTeamEvent };

async function requested() {
  try {
    return (await cookies()).get(WORKSPACE_COOKIE)?.value ?? null;
  } catch {
    return null;
  }
}

/** The signed-in user and the workspace they act in, for layouts and pages that adapt to it. */
export async function currentWorkspace() {
  const user = await requireUser();
  const workspace = await resolveWorkspace(prisma, user.id, await requested());
  return { user, ...workspace, permissions: permissionsOf(workspace) };
}

/** For a page that works inside a team workspace: the workspace, or a redirect when the role does not allow it. */
export async function requireWorkspace(permission) {
  const current = await currentWorkspace();
  if (!can(current, permission)) redirect("/dash?notice=role");
  return current;
}

/** The full record of the workspace's seller (the signed-in user in their own account). Server-side only. */
export async function workspaceSeller(workspace) {
  if (workspace.own) return workspace.user;
  const seller = await prisma.user.findUnique({ where: { id: workspace.sellerId } });
  if (!seller || seller.deletedAt) redirect("/dash");
  return seller;
}

/** For a page only the account owner uses: the user, or a redirect while they act in someone else's workspace. */
export async function requireOwnWorkspace() {
  const current = await currentWorkspace();
  if (!current.own) redirect("/dash?notice=owner");
  return current.user;
}

/**
 * For an API route that works inside a team workspace. Returns { response } to send back when the
 * caller is signed out or their role does not allow the action, otherwise the workspace.
 */
export async function apiWorkspace(permission) {
  const session = await getSession();
  const userId = session?.user?.id;
  if (!userId) return { response: fail("Not signed in", 401) };
  const workspace = await resolveWorkspace(prisma, userId, await requested());
  if (permission && !can(workspace, permission)) return { response: fail("Your role on this team does not allow that", 403) };
  return { userId, ...workspace };
}

/** For an API route only the owner of the active workspace may use (team management). */
export async function apiOwner() {
  const session = await getSession();
  const userId = session?.user?.id;
  if (!userId) return { response: fail("Not signed in", 401) };
  const workspace = await resolveWorkspace(prisma, userId, await requested());
  if (!workspace.own) return { response: fail("Only the account owner can do that", 403) };
  return { userId, ...workspace };
}
