"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

const ToastContext = createContext(null);

let nextId = 1;

const ACCENT = {
  default: "#b66dff",
  success: "#b66dff",
  error: "#f87171",
};

/**
 * Non-blocking notifications. Bottom-right stack, each slides in from the right
 * with a draining timer bar and slides back out - unlike a modal, the page
 * stays fully usable. Distinct from quickshop's white-card toasts by design.
 */
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timers = useRef(new Map());

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
    const timeout = setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
      timers.current.delete(id);
    }, 250);
    timers.current.set(`out-${id}`, timeout);
  }, []);

  const toast = useCallback(
    (title, message = "", { type = "default", duration = 4000 } = {}) => {
      const id = nextId++;
      setToasts((prev) => [...prev, { id, title, message, type, duration, leaving: false }]);
      const timeout = setTimeout(() => dismiss(id), duration);
      timers.current.set(id, timeout);
      return id;
    },
    [dismiss]
  );

  useEffect(() => {
    const map = timers.current;
    return () => map.forEach((t) => clearTimeout(t));
  }, []);

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[10000] flex w-[min(92vw,22rem)] flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto overflow-hidden rounded-xl border border-white/10 bg-[#0d0a12] shadow-2xl"
            style={{
              animation: t.leaving
                ? "qpToastOut 0.25s ease forwards"
                : "qpToastIn 0.3s cubic-bezier(0.16,1,0.3,1) both",
            }}
          >
            <div className="flex items-start gap-3 p-4">
              <span
                className="mt-1 h-full w-1 shrink-0 self-stretch rounded-full"
                style={{ backgroundColor: ACCENT[t.type] || ACCENT.default }}
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-white">{t.title}</p>
                {t.message && <p className="mt-0.5 text-xs font-medium text-white/50">{t.message}</p>}
              </div>
              <button
                onClick={() => dismiss(t.id)}
                aria-label="Dismiss"
                className="shrink-0 cursor-pointer text-white/30 transition-colors duration-200 hover:text-white"
              >
                &times;
              </button>
            </div>
            <div
              className="h-0.5 origin-left"
              style={{
                backgroundColor: ACCENT[t.type] || ACCENT.default,
                animation: `qpToastBar ${t.duration}ms linear forwards`,
              }}
            />
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/** Returns { toast }. Safe no-op if no provider is mounted. */
export function useToast() {
  const ctx = useContext(ToastContext);
  return ctx ?? { toast: () => {} };
}
