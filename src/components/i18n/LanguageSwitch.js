"use client";

import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, useTransition } from "react";

import { LANG_COOKIE, LANG_COOKIE_MAX_AGE, LANG_LABELS, LANGS, normaliseLang, prefersPolish } from "@/lib/i18n";
import { SITE_LANG_LABELS } from "@/lib/site-lang";
import { segmentClass, segmentGroupClass } from "@/components/ui/styles";

const subscribeNothing = () => () => {};

function browserLang() {
  const saved = document.cookie.split("; ").find((part) => part.startsWith(`${LANG_COOKIE}=`));
  const chosen = normaliseLang(saved?.slice(LANG_COOKIE.length + 1));
  if (chosen) return chosen;
  return prefersPolish((navigator.languages ?? [navigator.language]).join(",")) ? "pl" : "en";
}

export function saveLang(lang) {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${LANG_COOKIE}=${lang}; Path=/; Max-Age=${LANG_COOKIE_MAX_AGE}; SameSite=Lax${secure}`;
}

const labelOf = (lang) => LANG_LABELS[lang] ?? SITE_LANG_LABELS[lang] ?? lang;

const selectClass =
  "h-9 rounded-qp-control border border-white/10 bg-[var(--qp-raised)] pl-3 pr-8 text-sm font-semibold text-white outline-none transition-colors hover:border-white/20 focus-visible:border-[var(--qp-accent)] focus-visible:ring-2 focus-visible:ring-[var(--qp-accent)]/40";

// The dashboard offers English and Polish as two buttons; the public site passes its 19 languages and gets a list.
// onPick replaces the default refresh, for pages whose address carries the language (the docs).
export default function LanguageSwitch({ value, langs = LANGS, label = "Language", className = "", onPick }) {
  const router = useRouter();
  const detected = useSyncExternalStore(subscribeNothing, browserLang, () => null);
  const [picked, setPicked] = useState(null);
  const [pending, startTransition] = useTransition();
  const current = picked ?? value ?? detected;

  const choose = (lang) => {
    if (lang === current && picked) return;
    saveLang(lang);
    setPicked(lang);
    startTransition(() => {
      if (onPick) return onPick(lang);
      // A ?lang= in the address would outrank the saved choice, so take it out.
      const url = new URL(window.location.href);
      if (url.searchParams.has("lang")) {
        url.searchParams.delete("lang");
        router.replace(`${url.pathname}${url.search}${url.hash}`, { scroll: false });
      } else {
        router.refresh();
      }
    });
  };

  if (langs.length > 3) {
    return (
      <label className={`relative inline-flex w-fit items-center ${className}`}>
        <span className="sr-only">{label}</span>
        <select
          value={current ?? ""}
          aria-busy={pending || undefined}
          onChange={(event) => choose(event.target.value)}
          className={`${selectClass} appearance-none`}
        >
          {langs.map((lang) => (
            <option key={lang} value={lang} lang={lang}>
              {labelOf(lang)}
            </option>
          ))}
        </select>
        <svg viewBox="0 0 12 12" aria-hidden="true" className="pointer-events-none absolute right-3 h-3 w-3 text-white/50">
          <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </label>
    );
  }

  return (
    <div role="radiogroup" aria-label={label} aria-busy={pending || undefined} className={`${segmentGroupClass} w-fit ${className}`}>
      {langs.map((lang) => (
        <button
          key={lang}
          type="button"
          role="radio"
          lang={lang}
          aria-checked={current === lang}
          onClick={() => choose(lang)}
          className={segmentClass(current === lang)}
        >
          {labelOf(lang)}
        </button>
      ))}
    </div>
  );
}
