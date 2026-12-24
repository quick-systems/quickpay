"use client";

import { use } from "react";

import { I18nProvider } from "@/components/i18n/I18nProvider";
import { loadDashMessages } from "@/content/i18n";

// The dashboard's text in one language. Only that language's words are loaded, by the browser itself, and the page
// waits for them, so nothing shows in English first and the server sends no dictionary with the page. English has
// no words to load. Pages that exist in English and Polish only pass one of those two.
export default function DashProvider({ lang = "en", children }) {
  const words = lang === "en" ? null : use(loadDashMessages(lang));
  return (
    <I18nProvider lang={lang} messages={words?.messages ?? null} api={words?.api ?? null}>
      {children}
    </I18nProvider>
  );
}
