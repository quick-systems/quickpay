import GuildCard from "@/components/dash/GuildCard";
import { panelClass } from "@/components/ui/styles";
import { englishT } from "@/lib/i18n";

export default function GuildRows({ guilds, t = englishT }) {
  return (
    <ul className={`${panelClass} divide-y divide-white/[0.06] overflow-hidden`}>
      {guilds.map((guild) => (
        <li key={guild.id}>
          <GuildCard guild={guild} inviteUrl={guild.inviteUrl} t={t} />
        </li>
      ))}
    </ul>
  );
}
