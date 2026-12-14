"use client";

import { useCallback, useState, useSyncExternalStore } from "react";

function subscribeStorage(callback) {
  window.addEventListener("storage", callback);
  return () => window.removeEventListener("storage", callback);
}

// The cookie policy lists one key for closed dashboard notices, so every notice is a word in it.
// "1" is what the migration notice stored before there were others.
export const NOTICES_KEY = "qp-migration-notice-dismissed";

export function closedNotices(raw) {
  if (!raw) return [];
  if (raw === "1") return ["migration"];
  return String(raw).split(" ").filter(Boolean);
}

export function useDismissibleNotice(id, showWhenBlocked = false, serverVisible = false) {
  const [dismissed, setDismissed] = useState(false);
  const getSnapshot = useCallback(() => {
    try {
      return !closedNotices(window.localStorage.getItem(NOTICES_KEY)).includes(id);
    } catch {
      return showWhenBlocked;
    }
  }, [id, showWhenBlocked]);
  const visible = useSyncExternalStore(subscribeStorage, getSnapshot, () => serverVisible);
  const write = (list) => {
    try {
      window.localStorage.setItem(NOTICES_KEY, list.join(" "));
    } catch {
      // Remembered for this visit only when browser storage is unavailable.
    }
  };
  const dismiss = () => {
    let list = [];
    try {
      list = closedNotices(window.localStorage.getItem(NOTICES_KEY));
    } catch {
      list = [];
    }
    if (!list.includes(id)) write([...list, id]);
    setDismissed(true);
  };
  const restore = () => {
    try {
      write(closedNotices(window.localStorage.getItem(NOTICES_KEY)).filter((item) => item !== id));
      window.dispatchEvent(new StorageEvent("storage", { key: NOTICES_KEY }));
    } catch {
      // Nothing stored, nothing to restore.
    }
    setDismissed(false);
  };
  return [visible && !dismissed, dismiss, restore];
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
