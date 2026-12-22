"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { usePresence } from "@/components/home/hooks";
import { saveLang } from "@/components/i18n/LanguageSwitch";
import { LOCALES } from "@/lib/locales";

// The homepage bar's language picker, as quickshop has one in its bar: a small code button that opens the list of
// the site's 19 languages, each in its own name with the English name beside it. The choice is saved like the
// footer's and the page renders again in it.
export default function NavLanguage({ value, label, align = "right", className = "" }) {
  const router = useRouter();
  const id = useId();
  const [open, setOpen] = useState(false);
  // The list stays a moment after closing, to fade out towards the button instead of vanishing.
  const [shown, closing] = usePresence(open);
  const [picked, setPicked] = useState(null);
  const [pending, startTransition] = useTransition();
  const rootRef = useRef(null);
  const listRef = useRef(null);
  const current = picked ?? value;
  const selected = LOCALES.find((locale) => locale.code === current) ?? LOCALES[0];

  useEffect(() => {
    if (!open) return;
    const onPointer = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => {
      if (event.key === "Escape") {
        setOpen(false);
        rootRef.current?.querySelector("button")?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    // Open on the current language, so a long list starts where the reader is.
    listRef.current?.querySelector('[aria-selected="true"]')?.focus({ preventScroll: false });
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const choose = (lang) => {
    setOpen(false);
    if (lang === current) return;
    saveLang(lang);
    setPicked(lang);
    startTransition(() => {
      // A ?lang= in the address would outrank the saved choice, so take it out.
      const url = new URL(window.location.href);
      if (url.searchParams.has("lang")) {
        url.searchParams.delete("lang");
        router.replace(`${url.pathname}${url.search}${url.hash}`, { scroll: false });
      } else {
        router.refresh();
      }
    });
  };

  const onListKey = (event) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    const options = [...(listRef.current?.querySelectorAll('[role="option"]') ?? [])];
    if (!options.length) return;
    if (step) {
      event.preventDefault();
      const at = options.indexOf(document.activeElement);
      options[(at + step + options.length) % options.length].focus();
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      options[event.key === "Home" ? 0 : options.length - 1].focus();
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  };

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        aria-label={`${label}: ${selected.label}`}
        aria-busy={pending || undefined}
        title={label}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-white/[0.04] px-2.5 font-mono text-[11px] font-bold uppercase tracking-wider text-white/70 outline-none ring-1 ring-white/[0.08] transition-colors duration-200 hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]/60"
      >
        <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 text-white/45" fill="none" aria-hidden="true">
          <circle cx="8" cy="8" r="6.25" stroke="currentColor" strokeWidth="1.3" />
          <path d="M1.75 8h12.5M8 1.75c1.7 1.75 2.5 3.83 2.5 6.25S9.7 12.5 8 14.25M8 1.75C6.3 3.5 5.5 5.58 5.5 8s.8 4.5 2.5 6.25" stroke="currentColor" strokeWidth="1.3" />
        </svg>
        <span lang={selected.html}>{selected.code}</span>
        <svg viewBox="0 0 12 12" className={`h-2.5 w-2.5 text-white/40 transition-transform duration-200 motion-reduce:transition-none ${open ? "rotate-180" : ""}`} aria-hidden="true">
          <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {shown && (
        <div
          ref={listRef}
          id={`${id}-list`}
          role="listbox"
          aria-label={label}
          onKeyDown={onListKey}
          inert={closing || undefined}
          data-closing={closing || undefined}
          data-align={align === "left" ? "left" : "right"}
          className={`lp-menu absolute top-full z-50 mt-2 max-h-[min(22rem,70vh)] w-72 max-w-[calc(100vw-2.5rem)] overflow-y-auto overscroll-contain rounded-xl border border-white/10 bg-[#0d0c12] p-1 shadow-2xl shadow-black/60 ${align === "left" ? "left-0" : "right-0"}`}
        >
          {LOCALES.map((locale) => {
            const on = locale.code === selected.code;
            return (
              <button
                key={locale.code}
                type="button"
                role="option"
                aria-selected={on}
                lang={locale.html}
                onClick={() => choose(locale.code)}
                className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm outline-none transition-colors duration-150 focus-visible:bg-white/[0.07] focus-visible:text-white ${
                  on ? "bg-[#8b3dff]/15 text-white" : "text-white/70 hover:bg-white/[0.05] hover:text-white"
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="w-6 shrink-0 font-mono text-[11px] font-bold uppercase text-white/45">{locale.code}</span>
                  <span className="truncate">{locale.label}</span>
                  {locale.code !== "en" && <span lang="en" className="truncate text-white/30">{locale.english}</span>}
                </span>
                {on && (
                  <svg viewBox="0 0 12 12" className="h-3 w-3 shrink-0 text-[#b66dff]" aria-hidden="true">
                    <path d="M2.5 6.2 5 8.6l4.5-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
