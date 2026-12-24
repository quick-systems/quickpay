import { apiWorkspace } from "@/lib/workspace";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { pageSettingsInput } from "@/lib/product-pages";

const SELECT = { id: true, pageEnabled: true, pageSlug: true, description: true, imageUrl: true, locale: true };

export async function PATCH(request, { params }) {
  const workspace = await apiWorkspace("websites.manage");
  if (workspace.response) return workspace.response;

  const { id } = await params;
  const current = await prisma.checkoutButton.findFirst({
    where: { id, website: { ownerId: workspace.sellerId, owner: { deletedAt: null, deletionRequestedAt: null } } },
    select: SELECT,
  });
  if (!current) return fail("Unknown button", 404);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }

  const input = pageSettingsInput(body, current);
  if (input.error) return fail(input.error);

  if (input.data.pageSlug && input.data.pageSlug !== current.pageSlug) {
    const taken = await prisma.checkoutButton.findFirst({ where: { pageSlug: input.data.pageSlug, id: { not: id } }, select: { id: true } });
    if (taken) return fail("That address is taken. Pick another one", 409);
  }

  try {
    const button = await prisma.checkoutButton.update({ where: { id }, data: input.data, select: SELECT });
    return ok({ page: button });
  } catch (error) {
    if (error?.code === "P2002") return fail("That address is taken. Pick another one", 409);
    throw error;
  }
}
