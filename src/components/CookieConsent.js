"use client";

import Link from "next/link";

import { useT } from "@/components/i18n/I18nProvider";
import { useCookieChoice } from "@/components/legal/useCookieChoice";
import { buttonClass, panelClass, textLinkClass } from "@/components/ui/styles";

// Rendered from the root layout, so it reads the language the page publishes through its I18nProvider and
// links the cookie policy in that same language.
export default function CookieConsent({ version = null }) {
  const t = useT();
  const { ready, choice, choose } = useCookieChoice(version);
  if (!ready || choice) return null;

  return (
    <div
      role="dialog"
      aria-label={t("Cookie choice")}
      lang={t.lang}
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
