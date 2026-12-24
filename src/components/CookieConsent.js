"use client";

import Link from "next/link";
import { Suspense, use, useMemo } from "react";

import { useT } from "@/components/i18n/I18nProvider";
import { useCookieChoice } from "@/components/legal/useCookieChoice";
import { loadBuyerWords, useBuyerLanguage } from "@/components/pay/buyer-language-store";
import { buttonClass, panelClass, textLinkClass } from "@/components/ui/styles";
import { createT } from "@/lib/i18n";
import { htmlLang } from "@/lib/locales";

// Rendered from the root layout, so it reads the language the page publishes: a buyer page's own, else the one of its
// I18nProvider. The cookie policy opens in Polish for Polish and in English for the rest.
export default function CookieConsent({ version = null }) {
  const t = useT();
  const buyer = useBuyerLanguage();
  const { ready, choice, choose } = useCookieChoice(version);
  if (!ready || choice) return null;
  if (!buyer || buyer === t.lang) return <Notice t={t} choose={choose} />;
  return (
    <Suspense fallback={null}>
      <BuyerNotice lang={buyer} choose={choose} />
    </Suspense>
  );
}

function BuyerNotice({ lang, choose }) {
  const words = use(loadBuyerWords(lang));
  const t = useMemo(() => createT(lang, words), [lang, words]);
  return <Notice t={t} choose={choose} />;
}

function Notice({ t, choose }) {
  return (
    <div
      role="dialog"
      aria-label={t("Cookie choice")}
      lang={htmlLang(t.lang)}
      className={`fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-[9998] mx-auto max-w-md ${panelClass} p-4 shadow-2xl shadow-black/60`}
    >
      <p className="text-sm font-medium text-white/70">
        {t("We use essential cookies to keep you signed in. With your consent we also use Vercel Analytics to count visits. Nothing is loaded for analytics until you accept.")}{" "}
        <Link href={`/cookies?lang=${t.lang === "pl" ? "pl" : "en"}`} className={textLinkClass}>
          {t("Cookie policy")}
        </Link>
      </p>
      <div className="mt-3 grid gap-2 sm:flex sm:flex-wrap sm:justify-end">
        <button type="button" onClick={() => choose(false)} className={`${buttonClass("primary")} pointer-coarse:min-h-11`}>
          {t("Reject analytics")}
        </button>
        <button type="button" onClick={() => choose(true)} className={`${buttonClass("primary")} pointer-coarse:min-h-11`}>
          {t("Accept analytics")}
        </button>
      </div>
    </div>
  );
}
