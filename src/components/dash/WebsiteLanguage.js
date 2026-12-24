"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import LanguagePicker from "@/components/i18n/LanguagePicker";
import { useToast } from "@/components/ToastContext";
import { Button } from "@/components/ui/controls";
import { Panel } from "@/components/dash/ui";
import { htmlLang, localeInfo } from "@/lib/locales";
import { payText } from "@/lib/pay-i18n";
import { useT } from "@/components/i18n/I18nProvider";

// The language's name in the dashboard's language, for the message after saving.
function languageName(locale, lang) {
  const info = localeInfo(locale);
  if (lang === "en") return info.english;
  try {
    return new Intl.DisplayNames([htmlLang(lang)], { type: "language" }).of(info.html) ?? info.label;
  } catch {
    return info.label;
  }
}

export default function WebsiteLanguage({ websiteId, initialLocale }) {
  const t = useT();
  const router = useRouter();
  const { toast } = useToast();
  const [saved, setSaved] = useState(initialLocale);
  const [locale, setLocale] = useState(initialLocale);
  const [saving, setSaving] = useState(false);
  const dirty = locale !== saved;

  const save = async () => {
    if (!dirty || saving) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/websites/${encodeURIComponent(websiteId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale }),
      });
      const data = await res.json().catch(() => ({ error: true }));
      if (data.error) toast(t("Could not save the language"), t.api(data.message, "Try again in a moment."), { type: "error" });
      else {
        setSaved(locale);
        toast(t("Language saved"), t("The checkout now speaks {language}.", { language: languageName(locale, t.lang) }), { type: "success" });
        router.refresh();
      }
    } catch {
      toast(t("Could not save the language"), t("Check your connection and try again."), { type: "error" });
    }
    setSaving(false);
  };

  return (
    <Panel
      id="website-language"
      title={t("Checkout language")}
      description={t("The buy button, the popup and the Stripe checkout use this language. A label you wrote on a button stays as written.")}
    >
      <div className="mt-6 flex max-w-sm flex-col gap-3">
        <LanguagePicker variant="field" align="left" label={t("Checkout language")} value={locale} onChange={setLocale} disabled={saving} />
        <p className="flex min-w-0 items-baseline gap-2 text-qp-hint text-qp-text-3" aria-live="polite">
          <span className="shrink-0">{t("Buy button")}</span>
          <span key={locale} lang={htmlLang(locale)} className="qp-dash-enter min-w-0 truncate font-semibold text-qp-text">
            {payText(locale, "popupBuy", { name: "VIP", price: "9.99", currency: "EUR" })}
          </span>
        </p>
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-white/5 pt-5">
        <Button variant="primary" busy={saving} disabled={!dirty} onClick={save}>
          {saving ? t("Saving") : t("Save language")}
        </Button>
        {dirty && !saving && (
          <Button variant="ghost" onClick={() => setLocale(saved)}>
            {t("Undo")}
          </Button>
        )}
      </div>
    </Panel>
  );
}
