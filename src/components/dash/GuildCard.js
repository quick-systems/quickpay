import Link from "next/link";

/**
 * A server the user can manage. The bot being present decides everything:
 * without it there is nothing to configure, so the only action is to add it.
 */
export default function GuildCard({ guild, inviteUrl }) {
  const initials = guild.name
    .split(" ")
    .map((word) => word[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <div className="flex items-center gap-4 rounded-2xl border border-white/10 bg-[#0d0a12] p-4 duration-200 hover:border-[#b66dff]/40">
      {guild.icon ? (
        // Discord CDN, so a plain img avoids configuring remote patterns.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={guild.icon}
          alt=""
          width={48}
          height={48}
          className="h-12 w-12 shrink-0 rounded-full object-cover"
        />
      ) : (
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-sm font-black text-white/50">
          {initials || "?"}
        </span>
      )}

      <div className="min-w-0 flex-1">
        <p className="truncate font-bold text-white">{guild.name}</p>
        <p className="mt-1 text-xs font-medium text-white/30">
          {guild.botAdded
            ? `${guild.productCount} product${guild.productCount === 1 ? "" : "s"}`
            : "Bot not added"}
        </p>
      </div>

      {guild.botAdded ? (
        <Link
          href={`/dash/guilds/${guild.id}`}
          className="shrink-0 rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm font-bold text-white/80 duration-200 hover:border-[#b66dff]/40 hover:text-white"
        >
          Manage
        </Link>
      ) : (
        <a
          href={inviteUrl}
          className="shrink-0 rounded-xl bg-[#611aa8] px-4 py-2 text-sm font-bold text-white duration-200 hover:bg-[#7a2bcc]"
        >
          Add bot
        </a>
      )}
    </div>
  );
}
