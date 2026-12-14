"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

import { useT } from "@/components/i18n/I18nProvider";

const ToastContext = createContext(null);

let nextId = 1;

const ACCENT = {
  default: "#b66dff",
  success: "#34d399",
  error: "#f87171",
};

export function ToastProvider({ children }) {
  const t = useT();
  const [toasts, setToasts] = useState([]);
  const timers = useRef(new Map());

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.map((item) => (item.id === id ? { ...item, leaving: true } : item)));
    const timeout = setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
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
      <div
        role="region"
        aria-label={t("Notifications")}
        aria-live="polite"
        className="pointer-events-none fixed bottom-4 right-4 z-[10000] flex w-[min(calc(100vw-2rem),22rem)] flex-col gap-2"
      >
        {toasts.map((item) => (
          <div
            key={item.id}
            role={item.type === "error" ? "alert" : undefined}
            className={`pointer-events-auto overflow-hidden rounded-qp-control border border-qp-line bg-qp-surface/95 shadow-2xl shadow-black/60 backdrop-blur ${
              item.leaving ? "qp-toast-out" : "qp-toast-in"
            }`}
          >
            <div className="flex items-start gap-3 p-4">
              <span
                aria-hidden="true"
                className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: ACCENT[item.type] || ACCENT.default }}
              />
              <div className="min-w-0 flex-1">
                <p className="break-words text-sm font-bold text-white">{item.title}</p>
                {item.message && <p className="mt-0.5 break-words text-xs font-medium text-white/55">{item.message}</p>}
              </div>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                aria-label={t("Dismiss")}
                className="-mr-1.5 -mt-1 flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-qp-small text-white/35 outline-none transition-colors duration-200 hover:bg-white/5 hover:text-white focus-visible:ring-2 focus-visible:ring-qp-accent/60"
              >
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-3.5 w-3.5" aria-hidden="true">
                  <path d="M5 5l10 10M15 5 5 15" strokeLinecap="round" />
                </svg>
              </button>
            </div>
            <div
              aria-hidden="true"
              className="h-0.5 origin-left opacity-60"
              style={{
                backgroundColor: ACCENT[item.type] || ACCENT.default,
                animation: `qpToastBar ${item.duration}ms linear forwards`,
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
