import { redirect } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { requireOwnWorkspace } from "@/lib/workspace";
import { getManageableGuilds, guildIconUrl } from "@/lib/discord";
import { guildSellerState } from "@/lib/guilds";
import { normaliseLocale } from "@/lib/locales";
import GuildWelcome from "@/components/dash/guild/GuildWelcome";
import { getT } from "@/lib/i18n-server";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Set up your server") };
}

function guessLocale(value) {
  const code = String(value ?? "").slice(0, 2).toLowerCase();
  return normaliseLocale(code);
}

export default async function GuildWelcomePage({ params }) {
  const user = await requireOwnWorkspace();
  const { id } = await params;

  const { guilds } = await getManageableGuilds(user.id);
  const discordGuild = guilds.find((guild) => guild.id === id);
  if (!discordGuild) redirect("/dash");

  const record = await prisma.guild.findUnique({
    where: { id },
    select: {
      botAdded: true,
      locale: true,
      currency: true,
      setupCompleted: true,
      owner: { select: { id: true, stripeAccountId: true, deletedAt: true, deletionRequestedAt: true } },
    },
  });
  if (!record?.botAdded) redirect(`/dash/guilds/${id}`);

  const sellerState = await guildSellerState(record.owner);
  const fresh = !record.setupCompleted && record.locale === "en";

  return (
    <GuildWelcome
      guild={{ id, name: discordGuild.name, icon: guildIconUrl(discordGuild) }}
      initialLocale={fresh ? guessLocale(discordGuild.preferred_locale ?? discordGuild.locale) : record.locale}
      initialCurrency={record.currency}
      sellerState={sellerState}
      isOwner={record.owner?.id === user.id}
    />
  );
}
