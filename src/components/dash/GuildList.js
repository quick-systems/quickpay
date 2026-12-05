"use client";

import { useMemo, useState } from "react";

import GuildCard from "@/components/dash/GuildCard";

export default function GuildList({ guilds }) {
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
            placeholder="Search servers"
            aria-label="Search servers"
            className="w-full rounded-xl border border-white/10 bg-[#0d0a12] px-4 py-2.5 pr-10 text-sm font-medium text-white outline-none duration-200 placeholder:text-white/30 focus:border-[#b66dff]/60"
          />
          {query && (
            <button
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-white/40 duration-200 hover:bg-white/5 hover:text-white"
            >
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-3.5 w-3.5">
                <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
              </svg>
            </button>
          )}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/10 px-6 py-10 text-center">
          <p className="text-sm font-medium text-white/50">No servers match &ldquo;{query}&rdquo;.</p>
          <button
            type="button"
            onClick={() => setQuery("")}
            className="mt-3 cursor-pointer rounded-lg text-sm font-bold text-[#c99bff] underline decoration-[#b66dff]/30 underline-offset-4 hover:text-white"
          >
            Clear search
          </button>
        </div>
      ) : (
        <ul className="qp-scroll grid max-h-[26rem] gap-2 overflow-y-auto pr-1">
          {filtered.map((guild) => (
            <li key={guild.id}>
              <GuildCard guild={guild} inviteUrl={guild.inviteUrl} />
            </li>
          ))}
        </ul>
      )}

      {query && filtered.length > 0 && (
        <p className="mt-3 font-mono text-xs text-white/40" aria-live="polite">
          {filtered.length} of {guilds.length}
        </p>
      )}
    </div>
  );
}
