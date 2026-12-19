import { apiWorkspace } from "@/lib/workspace";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { websiteCodeInput } from "@/lib/discounts";

const SELECT = {
  id: true,
  code: true,
  kind: true,
  percentOff: true,
  amountOff: true,
  currency: true,
  expiresAt: true,
  productIds: true,
  maxUses: true,
  usedCount: true,
  active: true,
  createdAt: true,
};

const view = (code) => ({ ...code, amountOff: code.amountOff === null ? null : Number(code.amountOff) });

async function ownedCode(websiteId, codeId, userId) {
  return prisma.discountCode.findFirst({
    where: { id: codeId, websiteId, website: { ownerId: userId } },
    select: { ...SELECT, website: { select: { buttons: { select: { id: true } } } } },
  });
}

export async function PATCH(request, { params }) {
  const workspace = await apiWorkspace("websites.manage");
  if (workspace.response) return workspace.response;

  const { id, codeId } = await params;
  const current = await ownedCode(id, codeId, workspace.sellerId);
  if (!current) return fail("Unknown code", 404);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }

  const input = websiteCodeInput(body, { productIds: current.website.buttons.map((button) => button.id), current });
  if (input.error) return fail(input.error);

  const updated = await prisma.discountCode.update({ where: { id: codeId }, data: input.data, select: SELECT });
  return ok({ code: view(updated) });
}

export async function DELETE(request, { params }) {
  const workspace = await apiWorkspace("websites.manage");
  if (workspace.response) return workspace.response;

  const { id, codeId } = await params;
  const current = await ownedCode(id, codeId, workspace.sellerId);
  if (!current) return fail("Unknown code", 404);

  await prisma.discountCode.delete({ where: { id: codeId } });
  return ok({ deleted: true });
}
