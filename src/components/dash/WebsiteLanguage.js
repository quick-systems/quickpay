"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { useToast } from "@/components/ToastContext";
import { Button } from "@/components/ui/controls";
import { choiceClass } from "@/components/ui/styles";
import { Panel } from "@/components/dash/ui";
import { LOCALES, localeInfo } from "@/lib/locales";
import { payText } from "@/lib/pay-i18n";

export default function WebsiteLanguage({ websiteId, initialLocale }) {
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
      if (data.error) toast("Could not save the language", data.message || "Try again in a moment.", { type: "error" });
      else {
        setSaved(locale);
        toast("Language saved", `The checkout now speaks ${localeInfo(locale).english}.`, { type: "success" });
        router.refresh();
      }
    } catch {
      toast("Could not save the language", "Check your connection and try again.", { type: "error" });
    }
    setSaving(false);
  };

  return (
    <Panel
      id="website-language"
      label="CHECKOUT LANGUAGE"
      title="What buyers read"
      description="The buy button, the popup and the Stripe checkout use this language. A label you wrote on a button stays as written."
    >
      <div role="radiogroup" aria-label="Checkout language" className="mt-6 grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 lg:grid-cols-3">
        {LOCALES.map((option) => {
          const active = option.code === locale;
          return (
            <button
              key={option.code}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={saving}
              onClick={() => setLocale(option.code)}
              className={`${choiceClass(active)} gap-3 px-3.5 py-2.5`}
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 font-mono text-[11px] font-bold uppercase">
                {option.code}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-bold" lang={option.html}>
                  {option.label}
                </span>
                <span className="block truncate text-[11px] font-medium text-white/40" lang={option.html}>
                  {payText(option.code, "popupBuy", { name: "VIP", price: "9.99", currency: "EUR" })}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-white/5 pt-5">
        <Button variant="primary" busy={saving} disabled={!dirty} onClick={save}>
          {saving ? "Saving" : "Save language"}
        </Button>
        {dirty && !saving && (
          <Button variant="ghost" onClick={() => setLocale(saved)}>
            Undo
          </Button>
        )}
      </div>
    </Panel>
  );
}
