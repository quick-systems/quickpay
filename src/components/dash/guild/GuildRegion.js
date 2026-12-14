"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { useToast } from "@/components/ToastContext";
import { BotLanguagePreview, CurrencyGrid, LanguageGrid } from "@/components/dash/guild/RegionPicker";
import { Button } from "@/components/ui/controls";
import { labelClass } from "@/components/ui/styles";
import { Panel } from "@/components/dash/ui";
import { useT } from "@/components/i18n/I18nProvider";

export default function GuildRegion({ guildId, locale: initialLocale, currency: initialCurrency }) {
  const t = useT();
  const [savedLocale, setSavedLocale] = useState(initialLocale);
  const [savedCurrency, setSavedCurrency] = useState(initialCurrency);
  const [locale, setLocale] = useState(initialLocale);
  const [currency, setCurrency] = useState(initialCurrency);
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  const router = useRouter();
  const dirty = locale !== savedLocale || currency !== savedCurrency;

  const save = async () => {
    setBusy(true);
    try {
      const response = await fetch(`/api/guilds/${encodeURIComponent(guildId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale, currency }),
      });
      const data = await response.json().catch(() => ({ error: true }));
      if (data.error) toast(t("Could not save"), t.api(data.message, "Try again in a moment."), { type: "error" });
      else {
        setSavedLocale(locale);
        setSavedCurrency(currency);
        toast(t("Language and currency saved"), t("The bot picks it up within a minute."), { type: "success" });
        router.refresh();
      }
    } catch {
      toast(t("Could not save"), t("Check your connection and try again."), { type: "error" });
    }
    setBusy(false);
  };

  return (
    <Panel
      id="guild-region"
      label={t("LANGUAGE AND CURRENCY")}
      title={t("How your shop speaks")}
      description={t("Buyers see the bot, the payment pages and the Stripe checkout in this language. Product names stay as you write them.")}
    >
      <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex min-w-0 flex-col gap-6">
          <div>
            <p className="mb-3 text-sm font-semibold text-white">{t("Language")}</p>
            <LanguageGrid value={locale} onChange={setLocale} disabled={busy} />
          </div>
          <div>
            <p className="text-sm font-semibold text-white">{t("Default currency")}</p>
            <p className="mb-3 mt-1 text-xs font-medium text-white/45">{t("New products start in this currency. Each product can still use its own.")}</p>
            <CurrencyGrid value={currency} onChange={setCurrency} disabled={busy} />
          </div>
        </div>
        <div className="lg:sticky lg:top-6 lg:self-start">
          <p className={`mb-3 ${labelClass}`}>{t("PREVIEW")}</p>
          <BotLanguagePreview locale={locale} />
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-white/5 pt-5">
        <Button variant="primary" onClick={save} busy={busy} disabled={!dirty}>
          {busy ? t("Saving") : t("Save")}
        </Button>
        {dirty && !busy && (
          <Button
            variant="ghost"
            onClick={() => {
              setLocale(savedLocale);
              setCurrency(savedCurrency);
            }}
          >
            {t("Undo")}
          </Button>
        )}
      </div>
    </Panel>
  );
}
