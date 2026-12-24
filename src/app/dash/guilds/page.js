import { requireOwnWorkspace } from "@/lib/workspace";
import { botInviteUrl, getGuildsWithBotState } from "@/lib/discord";
import { getBaseUrl } from "@/lib/stripe";
import { getT } from "@/lib/i18n-server";
import GuildList from "@/components/dash/GuildList";
import ReconnectButton from "@/components/dash/ReconnectButton";
import { Notice } from "@/components/ui/controls";
import { Empty, PageHeader, primaryLinkClass } from "@/components/dash/ui";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Discord servers") };
}

export default async function GuildsPage() {
  const user = await requireOwnWorkspace();
  const t = await getT();
  const { guilds, reauthorise } = await getGuildsWithBotState(user.id);
  const returnUrl = `${getBaseUrl()}/dash/guilds/added`;
  const rows = guilds.map((guild) => ({ ...guild, inviteUrl: botInviteUrl(guild.id, returnUrl, user.id) }));
  const both = rows.some((guild) => guild.botAdded) && rows.some((guild) => !guild.botAdded);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("Discord servers")}
        description={t("Add the bot to a server and members buy there with /buy.")}
        actions={
          both && (
            <a href="#add-bot" className={primaryLinkClass}>
              {t("Add a server")}
            </a>
          )
        }
      />
      {reauthorise ? (
        <Notice tone="accent" title={t("Discord needs permission again")} action={<ReconnectButton />}>
          {t("We could not read your server list. Signing in again restores it.")}
        </Notice>
      ) : rows.length === 0 ? (
        <Empty title={t("No servers to manage")}>{t("You need the Manage Server permission in a Discord server to sell there.")}</Empty>
      ) : (
        <GuildList guilds={rows} />
      )}
    </div>
  );
}
