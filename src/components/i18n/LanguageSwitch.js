"use client";

import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, useTransition } from "react";

import { LANG_COOKIE, LANG_COOKIE_MAX_AGE, LANG_LABELS, LANGS, normaliseLang, prefersPolish } from "@/lib/i18n";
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

// onPick replaces the default refresh, for pages whose address carries the language (the docs).
export default function LanguageSwitch({ value, label = "Language", className = "", onPick }) {
  const router = useRouter();
  const detected = useSyncExternalStore(subscribeNothing, browserLang, () => null);
  const [picked, setPicked] = useState(null);
  const [pending, startTransition] = useTransition();
  const current = picked ?? value ?? detected;

  const choose = (lang) => {
    if (lang === current && picked) return;
    saveLang(lang);
    setPicked(lang);
    startTransition(() => (onPick ? onPick(lang) : router.refresh()));
  };

  return (
    <div role="radiogroup" aria-label={label} aria-busy={pending || undefined} className={`${segmentGroupClass} w-fit ${className}`}>
      {LANGS.map((lang) => (
        <button
          key={lang}
          type="button"
          role="radio"
          lang={lang}
          aria-checked={current === lang}
          onClick={() => choose(lang)}
          className={segmentClass(current === lang)}
        >
          {LANG_LABELS[lang]}
        </button>
      ))}
    </div>
  );
}
