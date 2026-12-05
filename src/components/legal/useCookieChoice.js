"use client";

import { useCallback, useState, useSyncExternalStore } from "react";

import { COOKIE_CHOICE_EVENT, COOKIE_CHOICE_KEY, readCookieChoice, saveCookieChoice } from "@/lib/cookie-choice";

function subscribe(callback) {
  window.addEventListener("storage", callback);
  window.addEventListener(COOKIE_CHOICE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(COOKIE_CHOICE_EVENT, callback);
  };
}

function rawChoice() {
  try {
    return window.localStorage.getItem(COOKIE_CHOICE_KEY) ?? "";
  } catch {
    return "";
  }
}

export function useCookieChoice(version) {
  const raw = useSyncExternalStore(subscribe, rawChoice, () => null);
  const [session, setSession] = useState(null);
  const stored = raw === null ? null : readCookieChoice({ getItem: () => raw || null }, version);
  const choice = stored ?? session;
  const ready = raw !== null;
  const choose = useCallback(
    (analytics) => {
      const saved = saveCookieChoice(window.localStorage, version, analytics);
      if (!saved) setSession({ version, analytics: analytics === true });
      window.dispatchEvent(new Event(COOKIE_CHOICE_EVENT));
    },
    [version]
  );
  return { ready, choice, choose };
}
