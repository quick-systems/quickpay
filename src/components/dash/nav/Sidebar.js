"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { useT } from "@/components/i18n/I18nProvider";
import LanguagePicker from "@/components/i18n/LanguagePicker";
import WorkspaceSwitch from "@/components/dash/WorkspaceSwitch";
import CreateMenu from "@/components/dash/nav/CreateMenu";
import NavLinks from "@/components/dash/nav/NavLinks";
import UserRow from "@/components/dash/nav/UserRow";

export function Logo() {
  return (
    <Link href="/dash" className="flex w-fit shrink-0 items-center gap-2.5 rounded-qp-small outline-none focus-visible:ring-2 focus-visible:ring-qp-accent/60">
      <Image src="/logo.webp" width={28} height={28} alt="" loading="eager" />
      <span className="text-base font-semibold tracking-tight text-white">
        quick<span className="text-qp-accent-text">pay</span>
      </span>
    </Link>
  );
}

/** Everything in the sidebar, shared by the fixed one on wide screens and the drawer on tablets. */
export default function Sidebar({ user, workspace, teams, groups, onNavigate, closeButton = null }) {
  const t = useT();
  const pathname = usePathname();
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="relative z-10 flex shrink-0 flex-col gap-3 px-3 pb-4 pt-4">
        <div className="flex h-8 items-center justify-between gap-2 px-2">
          <Logo />
          {closeButton}
        </div>
        {teams.length > 0 && <WorkspaceSwitch current={workspace.own ? null : workspace.sellerId} teams={teams} ownLabel={t("My account")} />}
        {workspace.own && <CreateMenu wide />}
      </div>
      <nav aria-label={t("Dashboard")} className="qp-scroll min-h-0 flex-1 overflow-y-auto px-3 pb-4">
        <NavLinks groups={groups} pathname={pathname} onNavigate={onNavigate} />
      </nav>
      <div className="flex shrink-0 flex-col gap-2 border-t border-qp-line p-3">
        <LanguagePicker value={t.lang} label={t("Language")} variant="field" align="left" placement="top" />
        <UserRow user={user} own={workspace.own} />
      </div>
    </div>
  );
}
