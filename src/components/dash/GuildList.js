"use client";

import { useMemo, useState } from "react";

import GuildCard from "@/components/dash/GuildCard";
import { inputClass, panelClass, textLinkClass } from "@/components/ui/styles";
import { useT } from "@/components/i18n/I18nProvider";

export default function GuildList({ guilds }) {
  const t = useT();
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return guilds;
    return guilds.filter((guild) => guild.name.toLowerCase().includes(term));
  }, [guilds, query]);

  return (
    <div>
      {guilds.length > 5 && (
        <div className="relative mb-3">
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("Search servers")}
            aria-label={t("Search servers")}
            className={`${inputClass} pr-10`}
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label={t("Clear search")}
              className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-qp-small text-white/40 outline-none transition-colors duration-200 hover:bg-white/5 hover:text-white focus-visible:ring-2 focus-visible:ring-qp-accent/60"
            >
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-3.5 w-3.5" aria-hidden="true">
                <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
              </svg>
            </button>
          )}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-qp-panel border border-dashed border-qp-line px-6 py-10 text-center">
          <p className="break-words text-sm font-medium text-white/50">{t("No servers match \"{query}\".", { query })}</p>
          <button type="button" onClick={() => setQuery("")} className={`mt-3 cursor-pointer text-sm ${textLinkClass}`}>
            {t("Clear search")}
          </button>
        </div>
      ) : (
        <ul className={`qp-scroll max-h-[26rem] divide-y divide-white/[0.05] overflow-y-auto ${panelClass}`}>
          {filtered.map((guild) => (
            <li key={guild.id}>
              <GuildCard guild={guild} inviteUrl={guild.inviteUrl} t={t} />
            </li>
          ))}
        </ul>
      )}

      {query && filtered.length > 0 && (
        <p className="mt-3 font-mono text-xs text-white/40" aria-live="polite">
          {t("{shown} of {total}", { shown: filtered.length, total: guilds.length })}
        </p>
      )}
    </div>
  );
}
