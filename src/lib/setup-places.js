import { prisma } from "@/lib/prisma";
import { tipSettingsOf } from "@/lib/tip-input";
import { dominantCurrency } from "@/lib/website-settings";
import { websiteLabel } from "@/lib/website-name";
import { englishT } from "@/lib/i18n";

// Websites and Discord servers a seller can set a feature up on, for the guided setup flows.
export async function setupPlaces(userId, t = englishT, db = prisma) {
  const [websites, guilds] = await Promise.all([
    db.website.findMany({
      where: { ownerId: userId },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        name: true,
        domain: true,
        linkOnly: true,
        buttons: { orderBy: { createdAt: "asc" }, select: { id: true, name: true, price: true, currency: true, tipSettings: true } },
      },
    }),
    db.guild.findMany({
      where: { ownerId: userId, botAdded: true },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, currency: true },
    }),
  ]);

  return {
    websites: websites
      .filter((website) => !website.domain.startsWith("deleted-"))
      .map((website) => ({
        id: website.id,
        label: websiteLabel(website, t),
        domain: website.domain,
        linkOnly: website.linkOnly,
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
  };
}
