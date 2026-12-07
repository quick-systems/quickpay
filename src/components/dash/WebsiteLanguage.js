"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { useToast } from "@/components/ToastContext";
import { LOCALES, localeInfo } from "@/lib/locales";
import { payText } from "@/lib/pay-i18n";

export default function WebsiteLanguage({ websiteId, initialLocale }) {
  const router = useRouter();
  const { toast } = useToast();
  const [locale, setLocale] = useState(initialLocale);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch(`/api/websites/${websiteId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale }),
      });
      const data = await res.json();
      if (data.error) toast("Could not save", data.message || "Try again in a moment.", { type: "error" });
      else {
        toast("Saved", `The checkout now speaks ${localeInfo(locale).english}.`, { type: "success" });
        router.refresh();
      }
    } catch {
      toast("Could not save", "Check your connection and try again.", { type: "error" });
    }
    setSaving(false);
  };

  return (
    <section className="rounded-2xl border border-white/10 bg-[#0d0a12] p-6 sm:p-8">
      <p className="font-mono text-[10px] tracking-[0.3em] text-white/45">CHECKOUT LANGUAGE</p>
      <p className="mt-3 text-sm font-bold text-white">What buyers read</p>
      <p className="mt-1 text-xs font-medium text-white/45">The buy button, the popup and the Stripe checkout use this language. A label you set on the button stays as written.</p>
      <div role="radiogroup" aria-label="Checkout language" className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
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
              className={`flex cursor-pointer flex-col items-start rounded-xl border px-3 py-2.5 text-left outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-[#b66dff]/50 disabled:cursor-not-allowed ${
                active ? "border-[#b66dff]/60 bg-[#b66dff]/15 text-white" : "border-white/10 bg-white/5 text-white/65 hover:border-[#b66dff]/30 hover:text-white"
              }`}
            >
              <span className="text-sm font-bold" lang={option.html}>{option.label}</span>
              <span className="mt-0.5 w-full truncate text-[11px] font-medium text-white/40" lang={option.html}>
                {payText(option.code, "popupBuy", { name: "VIP", price: "9.99", currency: "EUR" })}
              </span>
            </button>
          );
        })}
      </div>
      <button
        type="button"
        onClick={save}
        disabled={saving || locale === initialLocale}
        className="mt-5 cursor-pointer rounded-xl bg-[#611aa8] px-6 py-3 text-sm font-bold text-white duration-200 hover:bg-[#7a2bcc] disabled:cursor-not-allowed disabled:opacity-50"
      >
        {saving ? "Saving..." : "Save"}
      </button>
    </section>
  );
}
