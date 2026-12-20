"use client";

import { use } from "react";

import { I18nProvider } from "@/components/i18n/I18nProvider";
import { loadSiteMessages } from "@/content/site";

const loading = new Map();
const load = (lang) => {
  if (!loading.has(lang)) loading.set(lang, loadSiteMessages(lang));
  return loading.get(lang);
};

// The public site in one of its 17 languages beyond English and Polish, loaded only when a visitor needs it.
export default function SiteProvider({ lang, children }) {
  const messages = use(load(lang));
  return (
    <I18nProvider lang={lang} messages={messages}>
      {children}
    </I18nProvider>
  );
}
