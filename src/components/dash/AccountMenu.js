"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { signOut } from "next-auth/react";

import { useT } from "@/components/i18n/I18nProvider";
import { msg } from "@/lib/i18n";

const DEFAULT_LINKS = [
  { href: "/dash", label: msg("Dashboard") },
  { href: "/dash/payouts", label: msg("Payouts") },
  { href: "/dash/account", label: msg("Account") },
  { href: "/", label: msg("Homepage") },
];

export default function AccountMenu({ name, email, image, links = DEFAULT_LINKS, nameShownFrom = "sm:inline" }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const container = useRef(null);
  const toggle = useRef(null);

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event) => {
      if (!container.current?.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      toggle.current?.focus();
    };
    const onFocus = (event) => {
      if (!container.current?.contains(event.target)) setOpen(false);
    };

    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    document.addEventListener("focusin", onFocus);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("focusin", onFocus);
    };
  }, [open]);

  const initials = (name || "?")
    .split(" ")
    .map((word) => word[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <div ref={container} className="relative">
      <button
        ref={toggle}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls="account-menu"
        aria-label={name ? t("Account menu for {name}", { name }) : t("Account menu")}
        className="flex h-10 cursor-pointer items-center gap-2 rounded-qp-control border border-qp-line bg-white/[0.04] px-1.5 outline-none transition-colors duration-200 hover:border-white/20 focus-visible:ring-2 focus-visible:ring-qp-accent/60 sm:pr-3"
      >
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={image} alt="" width={28} height={28} className="h-7 w-7 rounded-full object-cover" />
        ) : (
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-[10px] font-semibold text-white/60">
            {initials}
          </span>
        )}
        <span className="hidden max-w-32 truncate text-sm font-semibold text-white sm:inline">{name}</span>
      </button>

      <div
        id="account-menu"
        className={`absolute right-0 top-[calc(100%+8px)] z-50 w-60 origin-top-right rounded-qp-control border border-qp-line bg-qp-surface/95 p-1 shadow-2xl shadow-black/60 backdrop-blur transition-[opacity,transform,visibility] duration-200 motion-reduce:transition-none ${
          open ? "visible scale-100 opacity-100" : "invisible pointer-events-none scale-95 opacity-0"
        }`}
      >
        <div className="border-b border-white/5 px-3 py-3">
          <p className="truncate text-sm font-semibold text-white">{name}</p>
          {email && <p className="mt-0.5 truncate text-xs font-medium text-white/40">{email}</p>}
        </div>

        {links.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            onClick={() => setOpen(false)}
            className="block rounded-qp-small px-3 py-2 text-sm font-semibold text-white/70 outline-none transition-colors duration-200 hover:bg-white/5 hover:text-white focus-visible:bg-white/5 focus-visible:text-white"
          >
            {t(link.label)}
          </Link>
        ))}
        <button
          type="button"
          onClick={() => signOut({ callbackUrl: "/" })}
          className="block w-full cursor-pointer rounded-qp-small px-3 py-2 text-left text-sm font-semibold text-white/70 outline-none transition-colors duration-200 hover:bg-white/5 hover:text-red-400 focus-visible:bg-white/5 focus-visible:text-red-400"
        >
          {t("Sign out")}
        </button>
      </div>
    </div>
  );
}
