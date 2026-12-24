"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

import { iconButtonClass } from "@/components/ui/styles";
import { useT } from "@/components/i18n/I18nProvider";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const openStack = [];
let savedOverflow = null;

const subscribeNothing = () => () => {};

const WIDTHS = {
  sm: "sm:max-w-md",
  md: "sm:max-w-xl",
  lg: "sm:max-w-3xl",
  xl: "sm:max-w-5xl",
};

export default function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
  busy = false,
  tone = "default",
}) {
  const t = useT();
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  const [lastOpen, setLastOpen] = useState(open);
  const onClient = useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false
  );
  const panel = useRef(null);
  const restore = useRef(null);
  const closeRef = useRef(onClose);
  const busyRef = useRef(busy);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    closeRef.current = onClose;
    busyRef.current = busy;
  });

  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) setMounted(true);
    else setShown(false);
  }

  useEffect(() => {
    if (open) {
      restore.current = document.activeElement;
      const frame = requestAnimationFrame(() => setShown(true));
      return () => cancelAnimationFrame(frame);
    }
    if (!mounted) return;
    const timer = setTimeout(() => setMounted(false), 200);
    return () => clearTimeout(timer);
  }, [open, mounted]);

  useEffect(() => {
    if (!mounted || !open) return;

    const token = {};
    if (openStack.length === 0) {
      savedOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    openStack.push(token);

    const focusTimer = setTimeout(() => {
      const node = panel.current;
      if (!node) return;
      const preferred = node.querySelector("[data-autofocus]") || node.querySelector(FOCUSABLE);
      (preferred || node).focus();
    }, 30);

    const onKey = (event) => {
      if (openStack[openStack.length - 1] !== token) return;
      if (event.key === "Escape") {
        if (!busyRef.current) closeRef.current?.();
        return;
      }
      if (event.key !== "Tab" || !panel.current) return;
      const items = [...panel.current.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(focusTimer);
      document.removeEventListener("keydown", onKey);
      const index = openStack.indexOf(token);
      if (index !== -1) openStack.splice(index, 1);
      if (openStack.length === 0) {
        document.body.style.overflow = savedOverflow ?? "";
        savedOverflow = null;
      }
      if (restore.current?.isConnected && typeof restore.current.focus === "function") restore.current.focus();
    };
  }, [mounted, open]);

  if (!mounted || !onClient) return null;

  const accent = tone === "danger" ? "border-red-500/30" : "border-qp-line";

  return createPortal(
    <div
      className={`fixed inset-0 z-[9999] flex items-end justify-center transition-colors duration-200 sm:items-center sm:p-6 ${
        shown ? "bg-black/70 backdrop-blur-sm" : "bg-black/0"
      }`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose?.();
      }}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={`flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-qp-panel border bg-qp-surface shadow-2xl outline-none transition-all duration-200 ease-out sm:rounded-qp-panel ${accent} ${
          WIDTHS[size] ?? WIDTHS.md
        } ${shown ? "translate-y-0 opacity-100 sm:scale-100" : "translate-y-6 opacity-0 sm:translate-y-2 sm:scale-[0.98]"}`}
      >
        {(title || description) && (
          <div className="flex items-start justify-between gap-4 border-b border-white/5 px-6 pb-4 pt-5">
            <div className="min-w-0">
              {title && (
                <h2 id={titleId} className="text-lg font-bold text-qp-text in-[.qp-dash]:font-semibold">
                  {title}
                </h2>
              )}
              {description && (
                <div id={descriptionId} className="mt-1 text-sm font-medium text-white/50 in-[.qp-dash]:font-normal in-[.qp-dash]:text-qp-text-2 [&_b]:font-bold [&_b]:text-white">
                  {description}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => !busy && onClose?.()}
              disabled={busy}
              aria-label={t("Close")}
              className={`-mr-2 -mt-1 ${iconButtonClass}`}
            >
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4" aria-hidden="true">
                <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        )}

        {children && <div className="qp-scroll min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>}

        {footer && (
          <div className="flex flex-col-reverse gap-2 border-t border-white/5 bg-white/[0.02] px-6 py-4 sm:flex-row sm:items-center sm:justify-end">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.querySelector(".qp-dash") ?? document.body
  );
}
