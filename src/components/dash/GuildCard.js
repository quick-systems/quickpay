import Link from "next/link";

import { initials } from "@/lib/dash-stats";
import { buttonClass } from "@/components/ui/styles";
import { englishT } from "@/lib/i18n";

export function GuildAvatar({ name, icon, size = "md" }) {
  const box = size === "lg" ? "h-14 w-14 rounded-qp-panel text-base" : "h-9 w-9 rounded-full text-qp-hint";
  if (icon) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={icon} alt="" width={56} height={56} className={`${box} shrink-0 object-cover`} />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`${box} flex shrink-0 items-center justify-center border border-qp-line bg-qp-accent-strong/20 font-semibold text-qp-text`}
    >
      {initials(name) || "?"}
    </span>
  );
}

export default function GuildCard({ guild, inviteUrl, t = englishT }) {
  return (
    <div className="flex items-center gap-3 px-4 py-3 transition-colors duration-150 hover:bg-white/[0.025]">
      <GuildAvatar name={guild.name} icon={guild.icon} />

      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-qp-text">{guild.name}</p>
        <p className="truncate text-qp-hint text-qp-text-3">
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
          className={`${buttonClass("secondary", "sm")} shrink-0`}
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
          className={`${buttonClass("secondary", "sm")} shrink-0`}
        >
          {t("Add bot")}
        </a>
      )}
    </div>
  );
}
