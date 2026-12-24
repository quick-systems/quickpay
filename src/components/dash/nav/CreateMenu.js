"use client";

import Link from "next/link";
import { useId } from "react";

import { useT } from "@/components/i18n/I18nProvider";
import { CREATE } from "@/components/dash/nav/items";
import usePagePopover from "@/components/dash/nav/usePagePopover";

/** The "New" button and its menu. `wide` fills the sidebar's width; otherwise it is the small one in the top bar. */
export default function CreateMenu({ wide = false }) {
  const t = useT();
  const menuId = useId();
  const { open, setOpen, container, toggle } = usePagePopover();

  return (
    <div ref={container} className={`relative ${wide ? "w-full" : ""}`}>
      <button
        ref={toggle}
        type="button"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen(!open)}
        className={`flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-qp-control bg-qp-accent-strong px-3.5 text-sm font-semibold text-white outline-none transition-colors duration-150 hover:bg-qp-accent-hover focus-visible:ring-2 focus-visible:ring-qp-accent/60 focus-visible:ring-offset-2 focus-visible:ring-offset-qp-bg ${wide ? "w-full" : ""}`}
      >
        <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M10 4.5v11M4.5 10h11" strokeLinecap="round" />
        </svg>
        {t("New")}
      </button>
      <div
        id={menuId}
        className={`absolute top-[calc(100%+6px)] z-50 rounded-qp-control border border-qp-line bg-qp-raised p-1 shadow-xl shadow-black/50 transition-[opacity,scale,visibility] duration-150 motion-reduce:transition-none ${
          wide ? "inset-x-0 origin-top" : "right-0 w-72 origin-top-right"
        } ${open ? "visible scale-100 opacity-100" : "invisible pointer-events-none scale-[0.98] opacity-0"}`}
      >
        {CREATE.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => setOpen(false)}
            className="block rounded-qp-small px-3 py-2 outline-none transition-colors duration-150 hover:bg-white/[0.06] focus-visible:bg-white/[0.08]"
          >
            <span className="block text-sm font-semibold text-qp-text">{t(item.label)}</span>
            <span className="block text-qp-hint text-qp-text-3">{t(item.hint)}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
