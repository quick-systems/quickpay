import Link from "next/link";
import { redirect } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { getManageableGuilds, botInviteUrl, guildIconUrl } from "@/lib/discord";
import { getBaseUrl } from "@/lib/stripe";
import GuildProducts from "@/components/dash/GuildProducts";
import GuildCodes from "@/components/dash/GuildCodes";
import GuildNotifications from "@/components/dash/GuildNotifications";

export default async function GuildPage({ params }) {
  const user = await requireUser();
  const { id } = await params;

  // Permission comes from Discord, not from our database, so losing access to a
  // server takes effect immediately.
  const { guilds } = await getManageableGuilds(user.id);
  const discordGuild = guilds.find((guild) => guild.id === id);
  if (!discordGuild) redirect("/dash");

  const record = await prisma.guild.findUnique({
    where: { id },
    select: {
      id: true,
      botAdded: true,
      setupCompleted: true,
      notifyOnSale: true,
      webhookUrl: true,
      notifications: true,
      products: {
        orderBy: { createdAt: "asc" },
        select: { id: true, name: true, price: true, currency: true, grantRoleId: true, deliveryMessage: true },
      },
    },
  });

  const botAdded = Boolean(record?.botAdded);
  const icon = guildIconUrl(discordGuild);

  if (!botAdded) {
    const inviteUrl = botInviteUrl(id, `${getBaseUrl()}/dash/guilds/added`);

    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-white/10 bg-[#0d0a12] p-10 text-center">
        <h1 className="text-2xl font-black text-white">{discordGuild.name}</h1>
        <p className="mx-auto mt-3 max-w-sm text-sm font-medium text-white/50">
          The bot is not in this server yet. Adding it brings you straight back here.
        </p>
        <a
          href={inviteUrl}
          className="mt-8 inline-flex rounded-xl bg-[#611aa8] px-6 py-3 text-sm font-bold text-white duration-200 hover:bg-[#7a2bcc]"
        >
          Add bot to {discordGuild.name}
        </a>
        <Link href="/dash" className="mt-4 block text-sm font-bold text-white/40 duration-200 hover:text-white">
          Back to servers
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          {icon ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={icon} alt="" width={56} height={56} className="h-14 w-14 rounded-full object-cover" />
          ) : (
            <span className="flex h-14 w-14 items-center justify-center rounded-full border border-white/10 bg-white/5 font-black text-white/50">
              {discordGuild.name.slice(0, 2).toUpperCase()}
            </span>
          )}
          <div>
            <p className="font-mono text-xs tracking-[0.3em] text-[#b66dff]">SERVER</p>
            <h1 className="mt-2 text-2xl font-black text-white">{discordGuild.name}</h1>
          </div>
        </div>

        <Link
          href="/dash"
          className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm font-bold text-white/80 duration-200 hover:border-[#b66dff]/40 hover:text-white"
        >
          All servers
        </Link>
      </div>

      {!user.stripeAccountId && (
        <Link
          href="/dash/payouts"
          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#b66dff]/40 bg-[#0d0a12] p-6 duration-200 hover:border-[#b66dff]"
        >
          <div>
            <p className="font-bold text-white">Connect Stripe to sell here</p>
            <p className="mt-1 text-sm font-medium text-white/50">
              Products stay listed, but the bot cannot take payments until your account is connected.
            </p>
          </div>
          <span className="text-sm font-bold text-[#b66dff]">Set up payouts</span>
        </Link>
      )}

      <GuildProducts
        guildId={id}
        products={(record?.products ?? []).map((product) => ({ ...product, price: Number(product.price) }))}
      />

      <GuildCodes guildId={id} />

      <GuildNotifications
        guildId={id}
        notifyOnSale={record?.notifyOnSale ?? true}
        webhookUrl={record?.webhookUrl ?? ""}
        notifications={record?.notifications ?? null}
      />
    </div>
  );
}
