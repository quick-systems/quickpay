"use client";

import { useEffect, useId, useLayoutEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { usePresence } from "@/components/home/hooks";
import { useT } from "@/components/i18n/I18nProvider";
import { inputClass } from "@/components/ui/styles";
import { LANG_COOKIE, LANG_COOKIE_MAX_AGE } from "@/lib/i18n";
import { LOCALES } from "@/lib/locales";
import { findLocales, pickerText } from "@/lib/picker-i18n";

const GAP = 8;
const MARGIN = 10;
const MAX_HEIGHT = 368;
// Below this many languages the list is short enough to read, so it has no filter.
const FILTER_FROM = 6;

export function saveLang(lang) {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${LANG_COOKIE}=${lang}; Path=/; Max-Age=${LANG_COOKIE_MAX_AGE}; SameSite=Lax${secure}`;
}

// The list sits in the browser's top layer, so no dialog, panel or scroll area around the button can cut it off. It
// keeps to the side asked for while there is room, opens on the other one when there is not, and stays on screen.
function place(button, panel, { field, align, placement }) {
  const rect = button.getBoundingClientRect();
  const width = document.documentElement.clientWidth;
  const height = window.innerHeight;
  const above = rect.top - GAP - MARGIN;
  const below = height - rect.bottom - GAP - MARGIN;
  const fits = (room) => room >= Math.min(MAX_HEIGHT, 300);
  const up = placement === "top" ? fits(above) || above >= below : !fits(below) && above > below;
  const wide = Math.min(field ? Math.max(rect.width, 264) : 288, width - 2 * MARGIN);
  const left = align === "left" ? rect.left : rect.right - wide;
  panel.dataset.side = up ? "top" : "bottom";
  panel.style.width = `${wide}px`;
  panel.style.left = `${Math.max(MARGIN, Math.min(left, width - MARGIN - wide))}px`;
  panel.style.top = up ? "auto" : `${rect.bottom + GAP}px`;
  panel.style.bottom = up ? `${height - rect.top + GAP}px` : "auto";
  panel.style.maxHeight = `${Math.max(160, Math.min(MAX_HEIGHT, up ? above : below))}px`;
  return rect.bottom > 0 && rect.top < height;
}

const Globe = () => (
  <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0 opacity-60" fill="none" aria-hidden="true">
    <circle cx="8" cy="8" r="6.25" stroke="currentColor" strokeWidth="1.3" />
    <path d="M1.75 8h12.5M8 1.75c1.7 1.75 2.5 3.83 2.5 6.25S9.7 12.5 8 14.25M8 1.75C6.3 3.5 5.5 5.58 5.5 8s.8 4.5 2.5 6.25" stroke="currentColor" strokeWidth="1.3" />
  </svg>
);

const Chevron = ({ open, className }) => (
  <svg viewBox="0 0 12 12" className={`shrink-0 opacity-50 transition-transform duration-200 motion-reduce:transition-none ${className} ${open ? "rotate-180" : ""}`} aria-hidden="true">
    <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const Check = () => (
  <svg viewBox="0 0 12 12" className="h-3 w-3 shrink-0 text-(--lang-accent)" aria-hidden="true">
    <path d="M2.5 6.2 5 8.6l4.5-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

// Colors a page can set around the picker (--picker-ink, --picker-panel, --picker-accent, --picker-line), as the
// buyer pages do with the seller's own; without them it looks like the rest of quickpay.
const COLORS = Object.freeze({
  "--lang-ink": "var(--picker-ink, #fff)",
  "--lang-panel": "var(--picker-panel, var(--qp-raised, #141417))",
  "--lang-accent": "var(--picker-accent, var(--qp-accent, #b66dff))",
  "--lang-line": "var(--picker-line, var(--qp-line, rgb(255 255 255 / 0.1)))",
});

const BAR_CLASS =
  "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-(--lang-line) bg-(--lang-ink)/4 px-2.5 font-mono text-[11px] font-bold uppercase tracking-wider text-(--lang-ink)/75 outline-none transition-colors duration-200 hover:text-(--lang-ink) focus-visible:ring-2 focus-visible:ring-(--lang-accent)/60 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none";

/**
 * The one language picker: a button that opens the list of languages, each under its own name with the English one
 * beside it and a filter on top.
 *
 * value      the current language's code; null stands for the inherited one when `inherit` is given
 * onChange   makes it a form control: it reports the choice and does nothing else. Without it the choice becomes
 *            the site's and the dashboard's language: saved, and the page renders again in it.
 * variant    "bar" is a small button with the code, "field" a full width control for forms
 * inherit    { label } adds a first row for "no language of its own", with the value null
 * langs      the languages on offer, for pages written in fewer than all of them
 * lang       the language of the picker's own few words, for pages without a dictionary around them
 */
export default function LanguagePicker({
  value,
  onChange,
  label,
  variant = "bar",
  align = "right",
  placement = "bottom",
  className = "",
  disabled = false,
  inherit = null,
  langs = null,
  lang = null,
  id: forcedId,
  describedBy,
}) {
  const t = useT();
  const router = useRouter();
  const generated = useId();
  const id = forcedId ?? generated;
  const [open, setOpen] = useState(false);
  // The list stays a moment after closing, to fade out towards the button instead of vanishing.
  const [shown, closing] = usePresence(open);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [pending, startTransition] = useTransition();
  // While the page renders in a language just picked, the button already names it.
  const [current, setCurrent] = useOptimistic(value);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  const panelRef = useRef(null);
  const listRef = useRef(null);
  const searchRef = useRef(null);

  const words = lang ?? t.lang;
  const field = variant === "field";
  const offered = langs ? LOCALES.filter((locale) => langs.includes(locale.code)) : LOCALES;
  const inherited = Boolean(inherit) && (current === null || current === undefined);
  const selected = inherited ? null : (LOCALES.find((locale) => locale.code === current) ?? LOCALES[0]);
  const filterable = offered.length >= FILTER_FROM;
  const rows = [...(inherit && !query.trim() ? [null] : []), ...findLocales(query, offered)];
  const name = label ?? pickerText(words, "language");
  const shownName = selected ? selected.label : inherit.label;
  const optionId = (index) => `${id}-option-${index}`;
  const activeId = rows.length ? optionId(Math.min(active, rows.length - 1)) : undefined;

  const close = ({ focus = false } = {}) => {
    setOpen(false);
    if (focus) buttonRef.current?.focus({ preventScroll: true });
  };

  const toggle = () => {
    if (open) return close();
    const all = [...(inherit ? [null] : []), ...offered];
    setQuery("");
    setActive(Math.max(0, all.findIndex((row) => (row?.code ?? null) === (selected?.code ?? null))));
    setOpen(true);
  };

  const choose = (row) => {
    const next = row?.code ?? null;
    close({ focus: true });
    if (next === (selected?.code ?? null)) return;
    if (onChange) return onChange(next);
    saveLang(next);
    startTransition(() => {
      setCurrent(next);
      // A ?lang= in the address would outrank the saved choice, so take it out.
      const url = new URL(window.location.href);
      if (url.searchParams.has("lang")) {
        url.searchParams.delete("lang");
        // A full load, which keeps the scroll position: the router may remember that this address redirected to the
        // old language (polishPageRedirect) and would go straight back to it.
        window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
        window.location.reload();
      } else {
        router.refresh();
      }
    });
  };

  useLayoutEffect(() => {
    if (!open) return;
    const button = buttonRef.current;
    const panel = panelRef.current;
    const list = listRef.current;
    const options = { field, align, placement };
    place(button, panel, options);
    if (panel.showPopover && !panel.matches(":popover-open")) panel.showPopover();
    // Open on the current language, so a long list starts where the reader is.
    const chosen = list.querySelector('[aria-selected="true"]');
    if (chosen) list.scrollTop = chosen.offsetTop - (list.clientHeight - chosen.offsetHeight) / 2;
    // On a touch screen the filter would bring up the keyboard over the list, so it waits for a tap there.
    const touch = window.matchMedia("(pointer: coarse)").matches;
    ((!touch && searchRef.current) || list).focus({ preventScroll: true });

    const onPointer = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    const onMove = (event) => {
      if (event.target instanceof Node && panel.contains(event.target)) return;
      if (!place(button, panel, options)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    window.addEventListener("scroll", onMove, { capture: true, passive: true });
    window.addEventListener("resize", onMove);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("scroll", onMove, { capture: true });
      window.removeEventListener("resize", onMove);
    };
  }, [open, field, align, placement]);

  useEffect(() => {
    if (!open || !activeId) return;
    const list = listRef.current;
    const row = document.getElementById(activeId);
    if (!list || !row) return;
    if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
    else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight;
  }, [open, activeId]);

  const onKeyDown = (event) => {
    if (event.nativeEvent.isComposing) return;
    const last = rows.length - 1;
    const at = Math.min(active, last);
    const moves = { ArrowDown: at >= last ? 0 : at + 1, ArrowUp: at <= 0 ? last : at - 1, Home: 0, End: last };
    if (event.key in moves) {
      event.preventDefault();
      if (last >= 0) setActive(moves[event.key]);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (last >= 0) choose(rows[at]);
    } else if (event.key === " " && event.target === listRef.current) {
      event.preventDefault();
      if (last >= 0) choose(rows[at]);
    } else if (event.key === "Escape") {
      // Only the list closes, not the dialog or menu the picker may stand in.
      event.preventDefault();
      event.stopPropagation();
      event.nativeEvent.stopImmediatePropagation();
      close({ focus: true });
    } else if (event.key === "Tab") {
      // From the button on, Tab goes where it would with the list closed.
      close({ focus: true });
    }
  };

  const onButtonKey = (event) => {
    if (open || (event.key !== "ArrowDown" && event.key !== "ArrowUp")) return;
    event.preventDefault();
    toggle();
  };

  return (
    <div ref={rootRef} style={COLORS} className={`relative ${field ? "w-full min-w-0" : "w-fit"} ${className}`}>
      <button
        ref={buttonRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        aria-label={`${name}: ${shownName}`}
        aria-describedby={describedBy}
        aria-busy={pending || undefined}
        title={field ? undefined : name}
        onClick={toggle}
        onKeyDown={onButtonKey}
        className={field ? `${inputClass} flex cursor-pointer items-center gap-2.5 text-left` : BAR_CLASS}
      >
        <Globe />
        {field ? (
          <>
            <span lang={selected?.html} className="min-w-0 flex-1 truncate">
              {shownName}
            </span>
            {selected && <span className="shrink-0 font-mono text-[11px] font-bold uppercase opacity-45 in-[.qp-dash]:opacity-70">{selected.code}</span>}
          </>
        ) : (
          <span>{selected?.code ?? "-"}</span>
        )}
        <Chevron open={open} className={field ? "h-3 w-3" : "h-2.5 w-2.5"} />
      </button>

      {shown && (
        <div
          ref={panelRef}
          popover="manual"
          inert={closing || undefined}
          data-closing={closing || undefined}
          onKeyDown={onKeyDown}
          className="fixed inset-auto z-[10000] m-0 overflow-hidden rounded-xl border border-(--lang-line) bg-(--lang-panel) p-0 text-(--lang-ink) shadow-2xl shadow-black/50 transition-[opacity,translate] duration-200 ease-out data-closing:pointer-events-none data-closing:opacity-0 data-closing:duration-150 data-closing:data-[side=bottom]:-translate-y-1 data-closing:data-[side=top]:translate-y-1 starting:opacity-0 data-[side=bottom]:starting:-translate-y-1.5 data-[side=top]:starting:translate-y-1.5 motion-reduce:transition-none"
        >
          <div className="flex max-h-[inherit] flex-col">
            {filterable && (
              <div className="shrink-0 border-b border-(--lang-line) p-1.5">
                <input
                  ref={searchRef}
                  type="text"
                  role="combobox"
                  aria-expanded="true"
                  aria-autocomplete="list"
                  aria-controls={`${id}-list`}
                  aria-activedescendant={activeId}
                  aria-label={pickerText(words, "search")}
                  placeholder={pickerText(words, "search")}
                  value={query}
                  maxLength={40}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint="done"
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setActive(0);
                  }}
                  className="h-9 w-full rounded-lg bg-(--lang-ink)/5 px-3 text-base text-(--lang-ink) outline-none placeholder:text-(--lang-ink)/45 in-[.qp-dash]:placeholder:text-(--lang-ink)/60 focus-visible:ring-1 focus-visible:ring-(--lang-accent)/60 sm:text-sm"
                />
              </div>
            )}
            <div
              ref={listRef}
              id={`${id}-list`}
              role="listbox"
              tabIndex={-1}
              aria-label={name}
              aria-activedescendant={activeId}
              className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain p-1 outline-none"
            >
              {rows.map((row, index) => {
                const on = (row?.code ?? null) === (selected?.code ?? null);
                return (
                  <div
                    key={row?.code ?? "inherit"}
                    id={optionId(index)}
                    role="option"
                    aria-selected={on}
                    data-active={index === Math.min(active, rows.length - 1) || undefined}
                    onPointerMove={() => index !== active && setActive(index)}
                    onClick={() => choose(row)}
                    className={`flex min-h-10 cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm data-active:bg-(--lang-ink)/8 ${on ? "bg-(--lang-accent)/15 font-semibold" : "text-(--lang-ink)/80"}`}
                  >
                    {row ? (
                      <span className="flex min-w-0 items-baseline gap-2">
                        <span aria-hidden="true" className="w-6 shrink-0 font-mono text-[11px] font-bold uppercase opacity-50 in-[.qp-dash]:opacity-70">
                          {row.code}
                        </span>
                        <span lang={row.html} className="truncate">
                          {row.label}
                        </span>
                        {row.label !== row.english && (
                          <span lang="en" className="truncate font-normal opacity-45 in-[.qp-dash]:opacity-70">
                            {row.english}
                          </span>
                        )}
                      </span>
                    ) : (
                      <span className="min-w-0 truncate">{inherit.label}</span>
                    )}
                    {on && <Check />}
                  </div>
                );
              })}
            </div>
            {rows.length === 0 && (
              <p role="status" className="px-4 py-5 text-center text-sm opacity-60">
                {pickerText(words, "none")}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
