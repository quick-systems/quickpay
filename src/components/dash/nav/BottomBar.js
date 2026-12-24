"use client";

import Link from "next/link";

import { useT } from "@/components/i18n/I18nProvider";
import LanguagePicker from "@/components/i18n/LanguagePicker";
import WorkspaceSwitch from "@/components/dash/WorkspaceSwitch";
import NavIcon from "@/components/dash/nav/NavIcon";
import NavLinks from "@/components/dash/nav/NavLinks";
import UserRow from "@/components/dash/nav/UserRow";
import usePagePopover from "@/components/dash/nav/usePagePopover";
import { barItems, isActive } from "@/components/dash/nav/items";

const tab = (active) =>
  `flex min-w-0 flex-1 flex-col items-center gap-1 rounded-qp-small py-1.5 text-xs font-medium outline-none transition-colors duration-150 focus-visible:bg-white/[0.08] ${
    active ? "text-white" : "text-qp-text-2"
  }`;
const pill = (active) => `flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-150 ${active ? "bg-qp-accent/20 text-qp-accent-text" : ""}`;

/** The phone's navigation: the four main pages, and More with every page, the language and the account. */
export default function BottomBar({ user, workspace, teams, groups }) {
  const t = useT();
  const { open, setOpen, container, toggle, pathname } = usePagePopover();
  const main = barItems(groups);
  const elsewhere = !main.some((item) => isActive(item, pathname));
  const close = () => setOpen(false);

  return (
    <nav ref={container} aria-label={t("Dashboard")} className="fixed inset-x-0 bottom-0 z-40 border-t border-qp-line bg-qp-surface pb-[env(safe-area-inset-bottom)] md:hidden">
      {open && (
        <div
          id="more-menu"
          className="qp-menu-in qp-scroll absolute inset-x-2 bottom-[calc(100%+8px)] max-h-[min(36rem,calc(100dvh-7rem))] overflow-y-auto overscroll-contain rounded-qp-control border border-qp-line bg-qp-raised p-2 shadow-xl shadow-black/60"
        >
          <NavLinks groups={groups} pathname={pathname} onNavigate={close} columns />
          <div className="mt-4 flex flex-col gap-2 border-t border-qp-line px-1 pt-3">
            {teams.length > 0 && <WorkspaceSwitch current={workspace.own ? null : workspace.sellerId} teams={teams} ownLabel={t("My account")} />}
            <LanguagePicker value={t.lang} label={t("Language")} variant="field" align="left" placement="top" />
            <UserRow user={user} own={workspace.own} />
          </div>
        </div>
      )}
      <div className="flex items-stretch px-1 pt-1.5">
        {main.map((item) => {
          const active = isActive(item, pathname);
          return (
            <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className={tab(active)}>
              <span className={pill(active)}>
                <NavIcon name={item.icon} />
              </span>
              <span className="line-clamp-2 max-w-full text-center leading-[1.15] tracking-tight hyphens-auto">{t(item.short ?? item.label)}</span>
            </Link>
          );
        })}
        <button ref={toggle} type="button" aria-expanded={open} aria-controls="more-menu" onClick={() => setOpen(!open)} className={`${tab(elsewhere || open)} cursor-pointer`}>
          <span className={pill(elsewhere)}>
            <NavIcon name="more" />
          </span>
          <span className="line-clamp-2 max-w-full text-center leading-[1.15] tracking-tight hyphens-auto">{t("More")}</span>
        </button>
      </div>
    </nav>
  );
}
