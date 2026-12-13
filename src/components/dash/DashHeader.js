"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import AccountMenu from "@/components/dash/AccountMenu";
import { useT } from "@/components/i18n/I18nProvider";
import { msg } from "@/lib/i18n";

const NAV = [
  { href: "/dash", label: msg("Overview"), match: ["/dash/guilds"] },
  { href: "/dash/sales", label: msg("Sales") },
  { href: "/dash/websites", label: msg("Websites") },
  { href: "/dash/affiliates", label: msg("Affiliates") },
  { href: "/dash/tips", label: msg("Tips") },
  { href: "/dash/payouts", label: msg("Payouts") },
  { href: "/dash/account", label: msg("Account"), mobileOnly: true },
];

export function isActive(item, pathname) {
  if (!pathname) return false;
  if (pathname === item.href) return true;
  if (item.href !== "/dash" && pathname.startsWith(`${item.href}/`)) return true;
  return (item.match ?? []).some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

function NavLink({ item, active, onNavigate, stacked = false }) {
  const t = useT();
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      onClick={onNavigate}
      className={`relative whitespace-nowrap rounded-lg text-sm font-semibold outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-[#b66dff]/60 ${
        stacked ? "flex items-center justify-between px-4 py-3" : "px-3 py-2"
      } ${active ? "bg-white/[0.07] text-white" : "text-white/60 hover:bg-white/5 hover:text-white"}`}
    >
      {t(item.label)}
      {active && !stacked && (
        <span aria-hidden="true" className="absolute inset-x-3 -bottom-[13px] h-0.5 rounded-full bg-[#b66dff]" />
      )}
      {active && stacked && <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#b66dff]" />}
    </Link>
  );
}

export default function DashHeader({ user }) {
  const t = useT();
  const pathname = usePathname();
  const [hidden, setHidden] = useState(false);
  const [menuFor, setMenuFor] = useState(null);
  const lastY = useRef(0);
  const toggleRef = useRef(null);
  const menuOpen = menuFor !== null && menuFor === pathname;

  useEffect(() => {
    lastY.current = window.scrollY;

    const onScroll = () => {
      const y = window.scrollY;
      if (Math.abs(y - lastY.current) < 6) return;
      setHidden(y > lastY.current && y > 80);
      lastY.current = y;
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event) => {
      if (event.key !== "Escape") return;
      setMenuFor(null);
      toggleRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  const close = () => setMenuFor(null);

  return (
    <header
      className={`sticky top-0 z-50 border-b border-white/10 bg-black/80 backdrop-blur-md transition-transform duration-300 motion-reduce:transition-none ${
        hidden && !menuOpen ? "-translate-y-full" : "translate-y-0"
      }`}
    >
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-6">
          <Link href="/dash" className="flex shrink-0 items-center gap-3 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[#b66dff]/60">
            <Image src="/logo.webp" width={32} height={32} alt="quickpay" />
            <span className="hidden font-mono text-sm font-bold tracking-[0.2em] text-white sm:inline">
              quick<span className="text-[#b66dff]">pay</span>
            </span>
          </Link>

          <nav aria-label={t("Dashboard")} className="hidden items-center gap-1 md:flex">
            {NAV.filter((item) => !item.mobileOnly).map((item) => (
              <NavLink key={item.href} item={item} active={isActive(item, pathname)} />
            ))}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <AccountMenu name={user.name} email={user.email} image={user.image} />
          <button
            ref={toggleRef}
            type="button"
            aria-expanded={menuOpen}
            aria-controls="dash-mobile-nav"
            aria-label={menuOpen ? t("Close menu") : t("Open menu")}
            onClick={() => setMenuFor(menuOpen ? null : pathname)}
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-white/5 text-white/80 outline-none transition-colors duration-200 hover:border-[#b66dff]/40 hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]/60 md:hidden"
          >
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              {menuOpen ? (
                <path d="M5 5l10 10M15 5 5 15" strokeLinecap="round" />
              ) : (
                <path d="M3 6h14M3 10h14M3 14h14" strokeLinecap="round" />
              )}
            </svg>
          </button>
        </div>
      </div>

      {menuOpen && (
        <nav
          id="dash-mobile-nav"
          aria-label={t("Dashboard")}
          className="qp-menu-in border-t border-white/10 bg-black/95 px-4 pb-4 pt-2 md:hidden"
        >
          <div className="mx-auto flex max-w-6xl flex-col gap-1">
            {NAV.map((item) => (
              <NavLink key={item.href} item={item} active={isActive(item, pathname)} onNavigate={close} stacked />
            ))}
          </div>
        </nav>
      )}
    </header>
  );
}
