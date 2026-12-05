import Link from "next/link";

import { initials } from "@/lib/dash-stats";

export function GuildAvatar({ name, icon, size = "md" }) {
  const box = size === "lg" ? "h-14 w-14 rounded-2xl text-base" : "h-11 w-11 rounded-full text-sm";
  if (icon) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={icon} alt="" width={56} height={56} className={`${box} shrink-0 object-cover`} />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`${box} flex shrink-0 items-center justify-center border border-white/10 bg-gradient-to-br from-[#611aa8]/30 to-white/5 font-black text-white/70`}
    >
      {initials(name) || "?"}
    </span>
  );
}

export default function GuildCard({ guild, inviteUrl }) {
  return (
    <div className="flex items-center gap-4 rounded-2xl border border-white/10 bg-[#0d0a12] p-4 transition-colors duration-200 hover:border-[#b66dff]/40">
      <GuildAvatar name={guild.name} icon={guild.icon} />

      <div className="min-w-0 flex-1">
        <p className="truncate font-bold text-white">{guild.name}</p>
        <p className="mt-1 text-xs font-medium text-white/45">
          {guild.botAdded
            ? `${guild.productCount} product${guild.productCount === 1 ? "" : "s"}`
            : "Bot not added yet"}
        </p>
      </div>

      {guild.botAdded ? (
        <Link
          href={`/dash/guilds/${guild.id}`}
          aria-label={`Manage ${guild.name}`}
          className="shrink-0 rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm font-bold text-white/80 outline-none transition-colors duration-200 hover:border-[#b66dff]/40 hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]/50"
        >
          Manage
        </Link>
      ) : (
        <a
          href={inviteUrl}
          aria-label={`Add the bot to ${guild.name}`}
          className="shrink-0 rounded-xl bg-[#611aa8] px-4 py-2 text-sm font-bold text-white outline-none transition-colors duration-200 hover:bg-[#7a2bcc] focus-visible:ring-2 focus-visible:ring-[#b66dff]/60"
        >
          Add bot
        </a>
      )}
    </div>
  );
}
