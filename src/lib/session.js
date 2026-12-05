import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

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

  if (!user || user.deletedAt) redirect("/auth");

  return user;
}
