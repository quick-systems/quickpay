import Link from "next/link";

import { initials } from "@/lib/dash-stats";
import { buttonClass, surfaceClass } from "@/components/ui/styles";
import { englishT } from "@/lib/i18n";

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
      className={`${box} flex shrink-0 items-center justify-center border border-white/10 bg-[#611aa8]/20 font-black text-white/75`}
    >
      {initials(name) || "?"}
    </span>
  );
}

export default function GuildCard({ guild, inviteUrl, t = englishT }) {
  return (
    <div className={`flex items-center gap-4 rounded-2xl border border-white/10 ${surfaceClass} p-4 transition-colors duration-200 hover:border-white/20`}>
      <GuildAvatar name={guild.name} icon={guild.icon} />

      <div className="min-w-0 flex-1">
        <p className="truncate font-bold text-white">{guild.name}</p>
        <p className="mt-1 text-xs font-medium text-white/45">
          {!guild.botAdded
            ? t("Bot not added yet")
            : !guild.setupCompleted && guild.productCount === 0
              ? t("Bot added, setup not finished")
              : t.n(guild.productCount, "{count} product", "{count} products")}
        </p>
      </div>

      {guild.botAdded && !guild.setupCompleted && guild.productCount === 0 ? (
        <Link
          href={`/dash/guilds/${guild.id}/welcome`}
          aria-label={t("Set up {name}", { name: guild.name })}
          className={`${buttonClass("primary", "sm")} shrink-0`}
        >
          {t("Set up")}
        </Link>
      ) : guild.botAdded ? (
        <Link
          href={`/dash/guilds/${guild.id}`}
          aria-label={t("Manage {name}", { name: guild.name })}
          className={`${buttonClass("secondary", "sm")} shrink-0`}
        >
          {t("Manage")}
        </Link>
      ) : (
        <a
          href={inviteUrl}
          aria-label={t("Add the bot to {name}", { name: guild.name })}
          className={`${buttonClass("primary", "sm")} shrink-0`}
        >
          {t("Add bot")}
        </a>
      )}
    </div>
  );
}
