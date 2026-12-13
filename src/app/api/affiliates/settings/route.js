import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { cookieDaysInput } from "@/lib/affiliates";

export async function PATCH(request) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }

  const days = cookieDaysInput(body?.cookieDays);
  if (days.error) return fail(days.error);

  const updated = await prisma.user.updateMany({
    where: { id: session.user.id, deletedAt: null, deletionRequestedAt: null },
    data: { affiliateCookieDays: days.value },
  });
  if (!updated.count) return fail("This account is being deleted", 409);
  return ok({ cookieDays: days.value });
}
