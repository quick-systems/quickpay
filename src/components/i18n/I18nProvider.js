"use client";

import { createContext, useContext, useEffect, useMemo, useSyncExternalStore } from "react";

import { createT, englishT } from "@/lib/i18n";
import { htmlLang } from "@/lib/locales";

const I18nContext = createContext(null);

let active = englishT;
const listeners = new Set();

function publish(next) {
  active = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function I18nProvider({ lang = "en", messages = null, api = null, children }) {
  const t = useMemo(() => createT(lang, messages, api), [lang, messages, api]);

  useEffect(() => {
    publish(t);
    // The server already sends the visitor's language on <html>; leaving a translated page puts back whatever was
    // there before, since the root layout does not render again on a client-side navigation.
    const before = document.documentElement.lang;
    document.documentElement.lang = htmlLang(t.lang);
    return () => {
      publish(englishT);
      document.documentElement.lang = before || "en";
    };
  }, [t]);

  return <I18nContext.Provider value={t}>{children}</I18nContext.Provider>;
}

export function useT() {
  const scoped = useContext(I18nContext);
  const global = useSyncExternalStore(subscribe, () => active, () => englishT);
  return scoped ?? global;
}
