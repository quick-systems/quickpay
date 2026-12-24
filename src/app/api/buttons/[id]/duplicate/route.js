import { apiWorkspace } from "@/lib/workspace";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { PLAN_FIELDS, featureCheck } from "@/lib/plan-features";
import { withActiveSlots } from "@/lib/product-slots";
import { copySlug, duplicateData } from "@/lib/product-copy";
import { MAX_SCOPED_PRODUCTS } from "@/lib/discounts";
import { buttonOptionsOf } from "@/lib/button-schedule";
import { tipSettingsOf } from "@/lib/tip-input";

const SOURCE = {
  id: true,
  websiteId: true,
  name: true,
  price: true,
  currency: true,
  redirectUrl: true,
  tipSettings: true,
  description: true,
  imageUrl: true,
  pageEnabled: true,
  pageSlug: true,
  stockLimit: true,
  maxQuantity: true,
  publishAt: true,
  unpublishAt: true,
  locale: true,
};

const CREATED = { ...SOURCE, active: true };

// Copies a website product: its price, page, stock and options under a new name and page address. The copy starts
// active, so it takes an active-product slot. Active discount codes limited to the original also apply to the copy;
// switched off codes are left as they are.
export async function POST(request, { params }) {
  const workspace = await apiWorkspace("websites.manage");
  if (workspace.response) return workspace.response;

  const { id } = await params;
  const source = await prisma.checkoutButton.findFirst({
    where: { id, website: { ownerId: workspace.sellerId } },
    select: { ...SOURCE, website: { select: { owner: { select: PLAN_FIELDS } } } },
  });
  if (!source) return fail("Unknown button", 404);

  const advanced = featureCheck(source.website.owner, "advancedProducts").allowed;
  let slug = copySlug(source);
  for (let tries = 0; slug && tries < 5; tries++) {
    const taken = await prisma.checkoutButton.findFirst({ where: { pageSlug: slug }, select: { id: true } });
    if (!taken) break;
    slug = copySlug(source);
  }

  let result;
  try {
    result = await withActiveSlots(prisma, workspace.sellerId, 1, async (tx) => {
      const copy = await tx.checkoutButton.create({ data: duplicateData(source, { advanced, slug }), select: CREATED });
      const codes = await tx.discountCode.findMany({
        where: { websiteId: source.websiteId, active: true, productIds: { has: source.id } },
        select: { id: true, productIds: true },
      });
      for (const code of codes) {
        if (code.productIds.length >= MAX_SCOPED_PRODUCTS || code.productIds.includes(copy.id)) continue;
        await tx.discountCode.update({ where: { id: code.id }, data: { productIds: [...code.productIds, copy.id] } });
      }
      return copy;
    });
  } catch (error) {
    if (error?.code === "P2002") return fail("Could not pick a page address for the copy. Try again", 409);
    throw error;
  }
  if (result.refused) return result.refused;

  const { tipSettings, ...copy } = result.value;
  return ok(
    { button: { ...copy, ...buttonOptionsOf(copy), price: Number(copy.price), tip: tipSettingsOf(tipSettings, copy.currency) } },
    { status: 201 }
  );
}
