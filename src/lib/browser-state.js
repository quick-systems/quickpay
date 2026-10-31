"use client";

import { useCallback, useState, useSyncExternalStore } from "react";

function subscribeStorage(callback) {
  window.addEventListener("storage", callback);
  return () => window.removeEventListener("storage", callback);
}

export function useDismissibleNotice(key, showWhenBlocked = false) {
  const [dismissed, setDismissed] = useState(false);
  const getSnapshot = useCallback(() => {
    try {
      return !window.localStorage.getItem(key);
    } catch {
      return showWhenBlocked;
    }
  }, [key, showWhenBlocked]);
  const visible = useSyncExternalStore(subscribeStorage, getSnapshot, () => false);
  const dismiss = () => {
    try {
      window.localStorage.setItem(key, "1");
    } catch {
      // Dismiss for this visit even when browser storage is unavailable.
    }
    setDismissed(true);
  };
  return [visible && !dismissed, dismiss];
}

const motionQuery = "(prefers-reduced-motion: reduce)";
function subscribeMotion(callback) {
  const media = window.matchMedia(motionQuery);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

export function useReducedMotion() {
  return useSyncExternalStore(
    subscribeMotion,
    () => window.matchMedia(motionQuery).matches,
    () => false
  );
}
