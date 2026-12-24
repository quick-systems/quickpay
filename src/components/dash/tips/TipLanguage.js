"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import LanguagePicker from "@/components/i18n/LanguagePicker";
import { useT } from "@/components/i18n/I18nProvider";
import { useToast } from "@/components/ToastContext";
import { localeInfo } from "@/lib/locales";

// The language of a tip page or tip button, changed right in the list and saved at once.
export default function TipLanguage({ id, name, locale: initial, siteLocale }) {
  const t = useT();
  const router = useRouter();
  const { toast } = useToast();
  const [locale, setLocale] = useState(initial);
  const [busy, setBusy] = useState(false);

  const save = async (next) => {
    const before = locale;
    setLocale(next);
    setBusy(true);
    try {
      const response = await fetch(`/api/buttons/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale: next }),
      });
      const data = await response.json().catch(() => ({ error: true }));
      if (data.error) throw new Error(t.api(data.message, "Try again in a moment."));
      toast(t("Language saved"), name, { type: "success" });
      router.refresh();
    } catch (error) {
      setLocale(before);
      toast(t("Could not save the language"), error instanceof TypeError ? t("Check your connection and try again.") : error.message, { type: "error" });
    }
    setBusy(false);
  };

  return (
    <LanguagePicker
      variant="field"
      className="sm:w-60"
      label={t("Language of {name}", { name })}
      value={locale}
      onChange={save}
      disabled={busy}
      inherit={{ label: t("Same as the website ({language})", { language: localeInfo(siteLocale).label }) }}
    />
  );
}
