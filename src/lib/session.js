import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/** Session for the current request, or null when signed out. */
export function getSession() {
  return getServerSession(authOptions);
}

export async function requireUser() {
  const session = await getSession();
  if (!session?.user?.id) redirect("/auth");

  let user = null;
  try {
    user = await prisma.user.findUnique({ where: { id: session.user.id } });
  } catch (error) {
    console.error("could not load the signed-in user:", error);
    throw error;
  }

  // The session row outlived its user (deleted account), so it is not valid.
  if (!user) redirect("/auth");

  return user;
}
