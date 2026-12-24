"use client";

import { useEffect, useSyncExternalStore } from "react";

import { loadDashMessages } from "@/content/i18n";
import { loadSiteMessages } from "@/content/site";

// The language of the buyer page on screen, for the parts of the root layout that show over it (the cookie notice).
let active = null;
const listeners = new Set();

function publish(lang) {
  active = lang;
  listeners.forEach((listener) => listener());
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function usePublishBuyerLanguage(lang) {
  useEffect(() => {
    publish(lang);
    return () => publish(null);
  }, [lang]);
}

/** The buyer page's language, or null on every other page. */
export const useBuyerLanguage = () => useSyncExternalStore(subscribe, () => active, () => null);

const loading = new Map();

/** The public site's words in one language, the same promise every time. Polish keeps them with the dashboard's. */
export function loadBuyerWords(lang) {
  if (!loading.has(lang)) loading.set(lang, lang === "pl" ? loadDashMessages("pl").then((words) => words.messages) : loadSiteMessages(lang));
  return loading.get(lang);
}
