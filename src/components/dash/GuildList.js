"use client";

import { useMemo, useState } from "react";

import GuildRows from "@/components/dash/GuildRows";
import { Section } from "@/components/dash/ui";
import { inputClass, textLinkClass } from "@/components/ui/styles";
import { useT } from "@/components/i18n/I18nProvider";

const SEARCH_FROM = 9;

/** Every server the seller manages: the ones with the bot first, then the ones it can be added to. */
export default function GuildList({ guilds }) {
  const t = useT();
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return guilds;
    return guilds.filter((guild) => guild.name.toLowerCase().includes(term));
  }, [guilds, query]);
  const withBot = filtered.filter((guild) => guild.botAdded);
  const withoutBot = filtered.filter((guild) => !guild.botAdded);

  return (
    <div className="flex flex-col gap-6">
      {guilds.length >= SEARCH_FROM && (
        <div className="relative max-w-md">
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("Search servers")}
            aria-label={t("Search servers")}
            className={`${inputClass} pr-11`}
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label={t("Clear search")}
              className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-qp-small text-qp-text-3 outline-none transition-colors duration-200 hover:text-white focus-visible:ring-2 focus-visible:ring-qp-accent/60"
            >
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-3.5 w-3.5" aria-hidden="true">
                <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
              </svg>
            </button>
          )}
          <p className="sr-only" aria-live="polite">
            {query ? t("{shown} of {total}", { shown: filtered.length, total: guilds.length }) : ""}
          </p>
        </div>
      )}

      {filtered.length === 0 && (
        <div className="rounded-qp-panel border border-dashed border-white/15 px-6 py-10 text-center">
          <p className="break-words text-sm text-qp-text-2">{t("No servers match \"{query}\".", { query })}</p>
          <button type="button" onClick={() => setQuery("")} className={`mt-3 cursor-pointer text-sm ${textLinkClass}`}>
            {t("Clear search")}
          </button>
        </div>
      )}
      {withBot.length > 0 && (
        <Section id="with-bot" title={t("Servers with the bot")}>
          <GuildRows guilds={withBot} t={t} />
        </Section>
      )}
      {withoutBot.length > 0 && (
        <Section id="add-bot" title={t("Add the bot to a server")} description={t("Servers where you have the Manage Server permission.")} className="scroll-mt-20">
          <GuildRows guilds={withoutBot} t={t} />
        </Section>
      )}
    </div>
  );
}
