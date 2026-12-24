import { cache } from "react";

import { prisma } from "@/lib/prisma";
import { pageVisible, slugInput } from "@/lib/product-pages";
import { publicCheckoutTheme } from "@/lib/checkout-theme";
import { websiteLabel } from "@/lib/website-name";
import { publicTipSettings, tipSettingsOf } from "@/lib/tip-input";
import { STOCK_FIELDS } from "@/lib/checkout-stock";
import { publicAvailability } from "@/lib/product-availability";
import { recurringOf } from "@/lib/website-subscriptions";
import { buyerLocale } from "@/lib/buyer-locale";

export const loadProductPage = cache(async (slug) => {
  const checked = slugInput(slug);
  if (checked.error) return null;
  const button = await prisma.checkoutButton.findUnique({
    where: { pageSlug: checked.value },
    select: {
      id: true,
      name: true,
      price: true,
      currency: true,
      tipSettings: true,
      interval: true,
      trialDays: true,
      locale: true,
      description: true,
      imageUrl: true,
      pageEnabled: true,
      pageSlug: true,
      ...STOCK_FIELDS,
      website: {
        select: {
          id: true,
          name: true,
          domain: true,
          locale: true,
          linkOnly: true,
          checkoutTheme: true,
          owner: { select: { id: true, stripeAccountId: true, deletedAt: true, deletionRequestedAt: true } },
        },
      },
    },
  });
  if (!pageVisible(button)) return null;
  const theme = publicCheckoutTheme(button.website.checkoutTheme);
  const shop = theme?.branding?.shopName || websiteLabel(button.website);
  const { availability, maxQuantity } = publicAvailability(button);
  return {
    id: button.id,
    slug: button.pageSlug,
    name: button.name,
    price: Number(button.price),
    currency: button.currency,
    recurring: recurringOf(button),
    tip: recurringOf(button) ? null : publicTipSettings(tipSettingsOf(button.tipSettings, button.currency)),
    description: button.description,
    imageUrl: button.imageUrl,
    websiteId: button.website.id,
    // The seller's choice; a buyer's ?lang= goes before it on the page itself.
    locale: buyerLocale(button),
    theme,
    shop,
    owner: button.website.owner,
    availability,
    maxQuantity,
  };
});
