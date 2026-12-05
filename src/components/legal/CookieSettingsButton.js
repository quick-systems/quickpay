"use client";

import { COOKIE_CHOICE_EVENT, clearCookieChoice } from "@/lib/cookie-choice";

const LABEL = { pl: "Ustawienia cookies", en: "Cookie settings" };

export default function CookieSettingsButton({ lang }) {
  const reopen = () => {
    clearCookieChoice(window.localStorage);
    window.dispatchEvent(new Event(COOKIE_CHOICE_EVENT));
  };
  return (
    <button
      type="button"
      onClick={reopen}
      className="cursor-pointer rounded-xl border border-white/10 bg-[#0d0a12] px-5 py-2.5 text-sm font-bold text-white/80 duration-200 hover:border-[#b66dff]/40 hover:text-white"
    >
      {LABEL[lang] ?? LABEL.en}
    </button>
  );
}
