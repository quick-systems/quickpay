"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import AccountMenu from "@/components/dash/AccountMenu";
import WorkspaceSwitch from "@/components/dash/WorkspaceSwitch";
import { useT } from "@/components/i18n/I18nProvider";
import { msg } from "@/lib/i18n";
import { setupHref } from "@/lib/setup-links";

const ICONS = {
  overview: "M3 10.5 10 4l7 6.5V16a1 1 0 0 1-1 1h-3.5v-4.5h-5V17H4a1 1 0 0 1-1-1v-5.5Z",
  sales: "M5 3h10v14l-2.5-1.5L10 17l-2.5-1.5L5 17V3Zm3 4h4m-4 3h4",
  payouts: "M3 8h14M4 8v7m4-7v7m4-7v7m4-7v7M2.5 17.5h15M10 2.5 17 6H3l7-3.5Z",
  websites: "M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm-7-7h14M10 3c2 2.2 2.8 4.5 2.8 7S12 14.8 10 17M10 3C8 5.2 7.2 7.5 7.2 10S8 14.8 10 17",
  tips: "M10 16.5s-6-3.6-6-8.2A3.3 3.3 0 0 1 10 6.4a3.3 3.3 0 0 1 6 1.9c0 4.6-6 8.2-6 8.2Z",
  affiliates: "M7 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm6 2a2.5 2.5 0 1 0 0-5M2 17c0-2.8 2.2-5 5-5s5 2.2 5 5M14 12c2.2 0 4 1.8 4 4",
  account: "M10 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm-6.5 7.5c.6-3.2 3.2-5 6.5-5s5.9 1.8 6.5 5",
  customers: "M10 9.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm-5.5 7.5c.5-2.9 2.7-4.5 5.5-4.5s5 1.6 5.5 4.5",
  team: "M7 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm6.5 0a2.5 2.5 0 1 0 0-5M1.5 17c0-3 2.5-5 5.5-5s5.5 2 5.5 5m1-5c2.4.2 4.5 2 4.5 5",
  more: "M4 10h.01M10 10h.01M16 10h.01",
};

// `need` is the team permission a page needs; `owner` pages are only for the account's owner.
const MONEY = [
  { href: "/dash", label: msg("Overview"), icon: "overview", match: ["/dash/guilds"] },
  { href: "/dash/sales", label: msg("Sales"), icon: "sales", need: "sales.view", match: ["/dash/exports"] },
  { href: "/dash/customers", label: msg("Customers"), icon: "customers", need: "customers.view" },
  { href: "/dash/payouts", label: msg("Payouts"), icon: "payouts", owner: true },
];

const SELLING = [
  { href: "/dash/websites", label: msg("Websites"), icon: "websites", need: "websites.manage" },
  { href: "/dash/tips", label: msg("Tips"), icon: "tips", owner: true },
  { href: "/dash/affiliates", label: msg("Affiliates"), icon: "affiliates", need: "affiliates.view" },
];

const ACCOUNT = { href: "/dash/account", label: msg("Account"), icon: "account", owner: true, match: ["/dash/usage"] };
const TEAM = { href: "/dash/team", label: msg("Team"), icon: "team", owner: true };

const OWN = { own: true, permissions: null };
const allowed = (workspace) => (item) => (workspace.own ? true : !item.owner && (!item.need || workspace.permissions.includes(item.need)));

const CREATE = [
  { href: setupHref("/dash/websites", "page"), label: msg("Product page"), hint: msg("A link and QR code, no website needed") },
  { href: setupHref("/dash/websites", "embed"), label: msg("Checkout button"), hint: msg("One snippet for your own site") },
  { href: setupHref("/dash/tips", "tips"), label: msg("Tips and a goal"), hint: msg("Pay what you want, with stream alerts") },
  { href: setupHref("/dash/affiliates", "affiliate"), label: msg("Affiliate"), hint: msg("A partner link and code") },
];

const ACCOUNT_LINKS = [
  { href: "/dash", label: msg("Dashboard") },
  { href: "/dash/payouts", label: msg("Payouts") },
  { href: "/dash/team", label: msg("Team") },
  { href: "/dash/developers", label: msg("Developers") },
  { href: "/dash/account", label: msg("Account") },
  { href: "/dash/usage", label: msg("Plan and usage") },
  { href: "/", label: msg("Homepage") },
];
const MEMBER_LINKS = [
  { href: "/dash", label: msg("Dashboard") },
  { href: "/dash/team", label: msg("Your teams") },
  { href: "/", label: msg("Homepage") },
];

export function isActive(item, pathname) {
  if (!pathname) return false;
  if (pathname === item.href) return true;
  if (item.href !== "/dash" && pathname.startsWith(`${item.href}/`)) return true;
  return (item.match ?? []).some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

function Icon({ name, className = "h-4 w-4" }) {
  return (
    <svg viewBox="0 0 20 20" className={className} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

// Open on one page only: navigating away closes it without an effect.
function usePagePopover() {
  const pathname = usePathname();
  const [openOn, setOpenOn] = useState(null);
  const open = openOn !== null && openOn === pathname;
  const setOpen = (value) => setOpenOn(value ? pathname : null);
  const container = useRef(null);
  const toggle = useRef(null);

  useEffect(() => {
    if (!open) return;
    const outside = (event) => {
      if (!container.current?.contains(event.target)) setOpenOn(null);
    };
    const onKey = (event) => {
      if (event.key !== "Escape") return;
      setOpenOn(null);
      toggle.current?.focus();
    };
    document.addEventListener("mousedown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return { open, setOpen, container, toggle, pathname };
}

function CreateMenu() {
  const t = useT();
  const { open, setOpen, container, toggle } = usePagePopover();

  return (
    <div ref={container} className="relative">
      <button
        ref={toggle}
        type="button"
        aria-expanded={open}
        aria-controls="create-menu"
        onClick={() => setOpen(!open)}
        className="flex h-9 cursor-pointer items-center gap-1.5 rounded-qp-small bg-qp-accent-strong px-3 text-sm font-semibold text-white outline-none transition-colors duration-150 hover:bg-qp-accent-hover focus-visible:ring-2 focus-visible:ring-qp-accent/60 focus-visible:ring-offset-2 focus-visible:ring-offset-qp-bg"
      >
        <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M10 4.5v11M4.5 10h11" strokeLinecap="round" />
        </svg>
        <span className="hidden sm:inline">{t("New")}</span>
        <span className="sr-only sm:hidden">{t("Create something new")}</span>
      </button>
      <div
        id="create-menu"
        className={`absolute right-0 top-[calc(100%+6px)] z-50 w-72 origin-top-right rounded-qp-control border border-qp-line bg-qp-raised p-1 shadow-xl shadow-black/50 transition-[opacity,transform,visibility] duration-150 motion-reduce:transition-none ${
          open ? "visible scale-100 opacity-100" : "invisible pointer-events-none scale-[0.98] opacity-0"
        }`}
      >
        <p className="qp-label px-3 pb-1 pt-2">{t("Guided setup")}</p>
        {CREATE.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => setOpen(false)}
            className="block rounded-qp-small px-3 py-2 outline-none transition-colors duration-150 hover:bg-white/[0.05] focus-visible:bg-white/[0.06]"
          >
            <span className="block text-sm font-semibold text-white">{t(item.label)}</span>
            <span className="block text-xs text-white/50">{t(item.hint)}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}

function TopLink({ item, pathname }) {
  const t = useT();
  const active = isActive(item, pathname);
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={`rounded-qp-small px-3 py-1.5 text-sm font-medium outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-qp-accent/60 ${
        active ? "bg-white/[0.08] text-white" : "text-white/55 hover:text-white"
      }`}
    >
      {t(item.label)}
    </Link>
  );
}

function BottomBar({ workspace }) {
  const t = useT();
  const { open, setOpen, container, toggle, pathname } = usePagePopover();
  const visible = [...MONEY, ...SELLING, TEAM, ACCOUNT].filter(allowed(workspace));
  const BOTTOM = visible.slice(0, 4);
  const MORE = visible.slice(4);
  const moreActive = MORE.some((item) => isActive(item, pathname));

  const tab = (active) =>
    `flex min-w-0 flex-1 flex-col items-center gap-1 rounded-qp-small py-1.5 text-[11px] font-medium outline-none transition-colors duration-150 focus-visible:bg-white/[0.06] ${
      active ? "text-white" : "text-white/50"
    }`;
  const pill = (active) => `flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-150 ${active ? "bg-qp-accent/20 text-qp-accent-text" : ""}`;

  return (
    <nav ref={container} aria-label={t("Dashboard")} className="fixed inset-x-0 bottom-0 z-40 border-t border-qp-line bg-qp-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
      {open && (
        <div id="more-menu" className="qp-menu-in absolute inset-x-3 bottom-[calc(100%+8px)] rounded-qp-control border border-qp-line bg-qp-raised p-1 shadow-xl shadow-black/60">
          {MORE.map((item) => {
            const active = isActive(item, pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                onClick={() => setOpen(false)}
                className={`flex items-center gap-3 rounded-qp-small px-3 py-3 text-sm font-medium outline-none focus-visible:bg-white/[0.06] ${active ? "bg-white/[0.06] text-white" : "text-white/70"}`}
              >
                <Icon name={item.icon} />
                {t(item.label)}
              </Link>
            );
          })}
        </div>
      )}
      <div className="flex items-stretch gap-1 px-2 pt-1.5">
        {BOTTOM.map((item) => {
          const active = isActive(item, pathname);
          return (
            <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className={tab(active)}>
              <span className={pill(active)}>
                <Icon name={item.icon} className="h-[18px] w-[18px]" />
              </span>
              <span className="truncate">{t(item.label)}</span>
            </Link>
          );
        })}
        {MORE.length > 0 && (
          <button ref={toggle} type="button" aria-expanded={open} aria-controls="more-menu" onClick={() => setOpen(!open)} className={`${tab(moreActive || open)} cursor-pointer`}>
            <span className={pill(moreActive)}>
              <Icon name="more" className="h-[18px] w-[18px]" />
            </span>
            <span>{t("More")}</span>
          </button>
        )}
      </div>
    </nav>
  );
}

export default function DashHeader({ user, workspace = OWN, teams = [] }) {
  const t = useT();
  const pathname = usePathname();
  const show = allowed(workspace);
  const money = MONEY.filter(show);
  const selling = SELLING.filter(show);

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-qp-line bg-qp-bg/90 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-[1240px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-5">
            <Link href="/dash" className="flex shrink-0 items-center gap-2.5 rounded-qp-small outline-none focus-visible:ring-2 focus-visible:ring-qp-accent/60">
              <Image src="/logo.webp" width={30} height={30} alt="" loading="eager" />
              <span className="text-base font-semibold tracking-tight text-white">
                quick<span className="text-qp-accent-text">pay</span>
              </span>
            </Link>
            <nav aria-label={t("Dashboard")} className="hidden items-center md:flex">
              <div className="flex items-center gap-0.5">
                {money.map((item) => (
                  <TopLink key={item.href} item={item} pathname={pathname} />
                ))}
              </div>
              {selling.length > 0 && <span aria-hidden="true" className="mx-3 h-4 w-px bg-white/10" />}
              <div className="flex items-center gap-0.5">
                {selling.map((item) => (
                  <TopLink key={item.href} item={item} pathname={pathname} />
                ))}
              </div>
            </nav>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {teams.length > 0 && <WorkspaceSwitch current={workspace.own ? null : workspace.sellerId} teams={teams} ownLabel={t("My account")} />}
            {workspace.own && <CreateMenu />}
            <AccountMenu
              name={user.name}
              email={user.email}
              image={user.image}
              nameShownFrom="lg:inline"
              links={workspace.own ? ACCOUNT_LINKS : MEMBER_LINKS}
            />
          </div>
        </div>
        {!workspace.own && (
          <div className="border-t border-qp-accent/25 bg-qp-accent/[0.08]">
            <p className="mx-auto w-full max-w-[1240px] px-4 py-2 text-xs text-white/75 sm:px-6 lg:px-8">
              {t("You are working in {name}'s account as {role}.", { name: workspace.sellerName || t("a team"), role: t(workspace.roleLabel) })}
            </p>
          </div>
        )}
      </header>
      <BottomBar workspace={workspace} />
    </>
  );
}
