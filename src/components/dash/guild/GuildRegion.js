"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { useToast } from "@/components/ToastContext";
import { BotLanguagePreview, CurrencyGrid, LanguageGrid } from "@/components/dash/guild/RegionPicker";

export default function GuildRegion({ guildId, locale: savedLocale, currency: savedCurrency }) {
  const [locale, setLocale] = useState(savedLocale);
  const [currency, setCurrency] = useState(savedCurrency);
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  const router = useRouter();
  const dirty = locale !== savedLocale || currency !== savedCurrency;

  const save = async () => {
    setBusy(true);
    try {
      const response = await fetch(`/api/guilds/${guildId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale, currency }),
      });
      const data = await response.json();
      if (data.error) toast("Couldn't save", data.message, { type: "error" });
      else {
        toast("Language and currency saved", "The bot picks it up within a minute.");
        router.refresh();
      }
    } catch {
      toast("Couldn't save", "Please try again.", { type: "error" });
    }
    setBusy(false);
  };

  return (
    <div className="rounded-2xl border border-white/10 bg-[#0d0a12] p-8">
      <h2 className="text-xl font-bold text-white">Language and currency</h2>
      <p className="mt-2 text-sm font-medium text-white/50">
        Buyers see the bot, the payment pages and the Stripe checkout in this language. Product names stay as you write them.
      </p>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex flex-col gap-6">
          <div>
            <p className="mb-3 text-sm font-bold text-white">Language</p>
            <LanguageGrid value={locale} onChange={setLocale} disabled={busy} />
          </div>
          <div>
            <p className="mb-1 text-sm font-bold text-white">Default currency</p>
            <p className="mb-3 text-xs font-medium text-white/40">New products start in this currency. Each product can still use its own.</p>
            <CurrencyGrid value={currency} onChange={setCurrency} disabled={busy} />
          </div>
        </div>
        <div className="lg:sticky lg:top-6 lg:self-start">
          <p className="mb-3 font-mono text-[10px] tracking-[0.3em] text-white/35">PREVIEW</p>
          <BotLanguagePreview locale={locale} />
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={!dirty || busy}
          className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-r from-[#611aa8] to-[#b66dff] px-5 py-2.5 text-sm font-bold text-white outline-none transition-opacity duration-200 focus-visible:ring-2 focus-visible:ring-[#b66dff]/50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {busy ? "Saving" : "Save"}
        </button>
        {dirty && !busy && (
          <button type="button" onClick={() => { setLocale(savedLocale); setCurrency(savedCurrency); }} className="cursor-pointer rounded-lg px-2 text-sm font-bold text-white/50 outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]/50">
            Undo
          </button>
        )}
      </div>
    </div>
  );
}
