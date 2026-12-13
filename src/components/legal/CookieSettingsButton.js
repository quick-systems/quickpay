"use client";

import { COOKIE_CHOICE_EVENT, clearCookieChoice } from "@/lib/cookie-choice";
import { buttonClass } from "@/components/ui/styles";

const LABEL = { pl: "Ustawienia cookies", en: "Cookie settings" };

export default function CookieSettingsButton({ lang }) {
  const reopen = () => {
    clearCookieChoice(window.localStorage);
    window.dispatchEvent(new Event(COOKIE_CHOICE_EVENT));
  };
  return (
    <button type="button" onClick={reopen} className={buttonClass("secondary")}>
      {LABEL[lang] ?? LABEL.en}
    </button>
  );
}
