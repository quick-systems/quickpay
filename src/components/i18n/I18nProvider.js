"use client";

import { createContext, useContext, useEffect, useMemo, useSyncExternalStore } from "react";

import { createT, englishT } from "@/lib/i18n";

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
    document.documentElement.lang = t.lang;
    return () => {
      publish(englishT);
      document.documentElement.lang = "en";
    };
  }, [t]);

  return <I18nContext.Provider value={t}>{children}</I18nContext.Provider>;
}

export function useT() {
  const scoped = useContext(I18nContext);
  const global = useSyncExternalStore(subscribe, () => active, () => englishT);
  return scoped ?? global;
}
