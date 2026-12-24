"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";

import AccountMenu from "@/components/dash/AccountMenu";
import { usePresence } from "@/components/home/hooks";
import { useT } from "@/components/i18n/I18nProvider";
import LanguagePicker from "@/components/i18n/LanguagePicker";
import { msg } from "@/lib/i18n";
import { BILINGUAL_LANGS } from "@/lib/site-lang";

const LINKS = [
  { href: "#product", label: msg("Features") },
  { href: "#journey", label: msg("How it works") },
  { href: "#pricing", label: msg("nav::Pricing") },
  { href: "#faq", label: msg("FAQ") },
  { href: "/docs", label: msg("Docs") },
];

const SPIED = LINKS.filter((link) => link.href.startsWith("#"));

function AuthActions({ compact = false, onNavigate, hideSignIn = false }) {
  const t = useT();
  const { data: session, status } = useSession();

  if (session?.user && status !== "loading") {
    const { name, email, image } = session.user;
    return (
      <div className={`flex items-center gap-2 ${compact ? "w-full flex-col items-stretch" : ""}`}>
        <Link href="/dash" onClick={onNavigate} className={`lp-btn lp-btn-primary ${compact ? "lp-btn-lg" : "lp-btn-sm"}`}>
          {t("Go to dashboard")}
        </Link>
        {!compact && <AccountMenu name={name} email={email} image={image} />}
      </div>
    );
  }

  // While the session loads, the signed-out buttons hold their place invisibly, so the bar is laid out at its usual
  // width from the start and nothing beside it moves when they appear (most visitors here are signed out).
  const loading = status === "loading";
  return (
    <div
      aria-hidden={loading || undefined}
      inert={loading || undefined}
      className={`flex items-center gap-1.5 ${compact ? "w-full flex-col-reverse items-stretch gap-2" : ""} ${loading ? "invisible" : ""}`}
    >
      {/* In the phone menu both actions are full-width, touch-sized buttons. */}
      <Link
        href="/auth"
        onClick={onNavigate}
        data-sign-in=""
        className={`lp-btn ${compact ? "lp-btn-ghost lp-btn-lg" : "lp-btn-plain lp-btn-sm"} ${hideSignIn && !compact ? "hidden" : ""}`}
      >
        {t("Sign in")}
      </Link>
      <Link href="/auth" onClick={onNavigate} className={`lp-btn lp-btn-primary ${compact ? "lp-btn-lg" : "lp-btn-sm"}`}>
        {t("Start for free")}
      </Link>
    </div>
  );
}

export default function SiteNav() {
  // The section links point at the homepage; on the landing pages they lead back to it.
  const onHome = usePathname() === "/";
  const hrefFor = (href) => (href.startsWith("#") && !onHome ? `/${href}` : href);
  // The landing pages are written in English and Polish only.
  const langs = onHome ? undefined : BILINGUAL_LANGS;
  const t = useT();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  // The phone menu plays out when closed, so it stays mounted (and the bar stays solid under it) a moment longer.
  const [menuShown, menuClosing] = usePresence(open);
  const [current, setCurrent] = useState(null);
  const [pill, setPill] = useState(null);
  const [tight, setTight] = useState(false);
  const navRef = useRef(null);
  const linksRef = useRef(null);
  const actionsRef = useRef(null);
  const signInSpace = useRef(0);

  useEffect(() => {
    let frame = 0;
    const read = () => {
      frame = 0;
      setScrolled(window.scrollY > 12);
      const line = window.innerHeight * 0.35;
      const hit = SPIED.find((link) => {
        const rect = document.getElementById(link.href.slice(1))?.getBoundingClientRect();
        return rect && rect.top <= line && rect.bottom > line;
      });
      setCurrent(hit?.href ?? null);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };
    read();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);

  // The pill that slides under the link of the section on screen.
  useEffect(() => {
    const element = current ? linksRef.current?.querySelector(`a[href="${current}"]`) : null;
    setPill((previous) => (element ? { x: element.offsetLeft, w: element.offsetWidth } : previous && { ...previous, hidden: true }));
  }, [current]);

  // In English the bar holds the logo, the links and both account buttons; a longer language can run out of room on a
  // tablet or a small laptop. Then the plain "Sign in" steps aside: "Start for free" opens the same sign-in page.
  useEffect(() => {
    const nav = navRef.current;
    const links = linksRef.current;
    const actions = actionsRef.current;
    if (!nav || !links || !actions) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      if (!links.offsetWidth) return setTight(false);
      const signIn = actions.querySelector("[data-sign-in]");
      if (signIn?.offsetWidth) signInSpace.current = signIn.offsetWidth + 6;
      const actionsWidth = actions.offsetWidth + (signIn && !signIn.offsetWidth ? signInSpace.current : 0);
      const style = getComputedStyle(nav);
      const left = parseFloat(style.paddingLeft);
      const right = nav.clientWidth - parseFloat(style.paddingRight);
      const logo = nav.firstElementChild.offsetWidth;
      const gap = 16;
      const fits =
        getComputedStyle(links).position === "absolute"
          ? nav.clientWidth / 2 - links.scrollWidth / 2 - gap >= left + logo && nav.clientWidth / 2 + links.scrollWidth / 2 + gap <= right - actionsWidth
          : logo + links.scrollWidth + actionsWidth + 2 * gap <= right - left;
      setTight(!fits);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    const observer = new ResizeObserver(schedule);
    for (const element of [nav, links, actions]) observer.observe(element);
    schedule();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event) => event.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const solid = scrolled || menuShown;

  return (
    <header
      className={`lp-nav fixed inset-x-0 top-0 z-50 border-b ${
        solid ? "border-white/[0.08] bg-[#050507]/85 backdrop-blur-xl backdrop-saturate-150" : "border-transparent bg-transparent"
      }`}
    >
      <nav ref={navRef} aria-label={t("Main")} className={`relative mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-5 transition-[padding] duration-500 sm:px-6 ${scrolled ? "py-2.5" : "py-5"}`}>
        <Link href="/" className="flex items-center gap-2.5 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[#b66dff]/60">
          <Image src="/logo.webp" width={28} height={28} alt={t("quickpay logo")} priority />
          <span className="font-mono text-[13px] font-bold tracking-[0.2em] text-white">
            quick<span className="text-[#b66dff]">pay</span>
          </span>
        </Link>

        {/* From 1024px the links are centred on the bar itself, so they stay put when the account buttons replace
            their placeholder. Narrower bars have no room for that and keep the links in the row. */}
        <div ref={linksRef} className="relative hidden items-center gap-0.5 md:flex lg:absolute lg:left-1/2 lg:-translate-x-1/2">
          {pill && (
            <span
              className="lp-nav-pill"
              style={{ width: pill.w, transform: `translateX(${pill.x}px)`, opacity: pill.hidden ? 0 : 1 }}
              aria-hidden="true"
            />
          )}
          {LINKS.map((link) => (
            <Link key={link.href} href={hrefFor(link.href)} className="lp-nav-link" aria-current={current === link.href ? "true" : undefined}>
              {t(link.label)}
            </Link>
          ))}
        </div>

        <div ref={actionsRef} className="hidden items-center gap-2 md:flex">
          <LanguagePicker value={t.lang} langs={langs} label={t("Language")} />
          <AuthActions hideSignIn={tight} />
        </div>

        <button
          type="button"
          className="lp-btn lp-btn-plain lp-btn-sm md:hidden"
          aria-expanded={open}
          aria-controls="lp-mobile-menu"
          aria-label={open ? t("Close menu") : t("Open menu")}
          onClick={() => setOpen((value) => !value)}
        >
          {/* Two bars that turn into a cross while the menu is open (the CSS follows aria-expanded). */}
          <svg viewBox="0 0 20 20" className="lp-burger h-5 w-5" fill="none" aria-hidden="true">
            <path d="M3.5 7h13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            <path d="M3.5 13h13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      </nav>

      {menuShown && (
        <div
          id="lp-mobile-menu"
          inert={menuClosing || undefined}
          data-closing={menuClosing || undefined}
          className="lp-menu border-t border-white/[0.06] px-5 pb-6 pt-3 [transform-origin:top] md:hidden"
        >
          <div className="flex flex-col">
            {LINKS.map((link, index) => (
              <Link
                key={link.href}
                href={hrefFor(link.href)}
                onClick={() => setOpen(false)}
                style={{ "--i": index }}
                className="lp-menu-item rounded-lg px-2 py-3 text-base font-medium text-white/75 outline-none transition-colors hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]/60"
              >
                {t(link.label)}
              </Link>
            ))}
          </div>
          <div className="lp-menu-item mt-1 flex items-center justify-between border-t border-white/[0.06] px-2 pt-3" style={{ "--i": LINKS.length }}>
            <span className="text-sm font-semibold text-white/50">{t("Language")}</span>
            <LanguagePicker value={t.lang} langs={langs} label={t("Language")} />
          </div>
          <div className="mt-4">
            <AuthActions compact onNavigate={() => setOpen(false)} />
          </div>
        </div>
      )}
    </header>
  );
}
