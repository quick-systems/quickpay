import { prisma } from "@/lib/prisma";
import { tipSettingsOf } from "@/lib/tip-input";
import { dominantCurrency } from "@/lib/website-settings";
import { websiteLabel } from "@/lib/website-name";
import { englishT } from "@/lib/i18n";
import { PLAN_FIELDS, featureCheck } from "@/lib/plan-features";

/** Which discount code options the seller's plan unlocks, for the dashboard to show or lock them. */
export const promotionsView = (seller) => ({
  advancedCoupons: featureCheck(seller, "advancedCoupons").allowed,
  scheduledPromotions: featureCheck(seller, "scheduledPromotions").allowed,
  upgrade: featureCheck(seller, "advancedCoupons").upgrade?.name ?? null,
});

// Websites and Discord servers a seller can set a feature up on, for the guided setup flows.
export async function setupPlaces(userId, t = englishT, db = prisma) {
  const [websites, guilds, seller] = await Promise.all([
    db.website.findMany({
      where: { ownerId: userId },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        name: true,
        domain: true,
        linkOnly: true,
        locale: true,
        buttons: { orderBy: { createdAt: "asc" }, select: { id: true, name: true, price: true, currency: true, tipSettings: true } },
      },
    }),
    db.guild.findMany({
      where: { ownerId: userId, botAdded: true },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, currency: true },
    }),
    db.user.findUnique({ where: { id: userId }, select: PLAN_FIELDS }),
  ]);

  return {
    websites: websites
      .filter((website) => !website.domain.startsWith("deleted-"))
      .map((website) => ({
        id: website.id,
        label: websiteLabel(website, t),
        domain: website.domain,
        linkOnly: website.linkOnly,
        locale: website.locale,
        currency: dominantCurrency(website.buttons, "EUR"),
        buttons: website.buttons.map((button) => ({
          id: button.id,
          name: button.name,
          price: Number(button.price),
          currency: button.currency,
          tip: tipSettingsOf(button.tipSettings, button.currency),
        })),
      })),
    guilds: guilds.map((guild) => ({ id: guild.id, name: guild.name || t("Discord server"), currency: guild.currency ?? "EUR" })),
    promotions: promotionsView(seller),
  };
}
