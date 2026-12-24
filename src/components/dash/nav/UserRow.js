"use client";

import Link from "next/link";
import { signOut } from "next-auth/react";

import { useT } from "@/components/i18n/I18nProvider";
import { iconButtonClass } from "@/components/ui/styles";
import NavIcon from "@/components/dash/nav/NavIcon";
import { initials } from "@/lib/dash-stats";

function Face({ user }) {
  if (user.image) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={user.image} alt="" width={32} height={32} className="h-8 w-8 shrink-0 rounded-full object-cover" />;
  }
  return (
    <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-semibold text-qp-text-2">
      {initials(user.name) || "?"}
    </span>
  );
}

/** Who is signed in, and the way out. The name leads to the account page where that page is theirs to open. */
export default function UserRow({ user, own }) {
  const t = useT();
  const who = (
    <>
      <Face user={user} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-qp-text">{user.name || t("Your account")}</span>
        {user.email && <span className="block truncate text-xs text-qp-text-3">{user.email}</span>}
      </span>
    </>
  );
  return (
    <div className="flex items-center gap-1">
      {own ? (
        <Link
          href="/dash/account"
          className="flex min-w-0 flex-1 items-center gap-2.5 rounded-qp-small p-1.5 outline-none transition-colors duration-150 hover:bg-white/[0.05] focus-visible:ring-2 focus-visible:ring-qp-accent/60"
        >
          {who}
        </Link>
      ) : (
        <div className="flex min-w-0 flex-1 items-center gap-2.5 p-1.5">{who}</div>
      )}
      <button type="button" onClick={() => signOut({ callbackUrl: "/" })} aria-label={t("Sign out")} title={t("Sign out")} className={iconButtonClass}>
        <NavIcon name="signOut" />
      </button>
    </div>
  );
}
