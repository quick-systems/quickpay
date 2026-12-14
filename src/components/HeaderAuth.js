"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";

import AccountMenu from "@/components/dash/AccountMenu";
import { buttonClass } from "@/components/ui/styles";
import { useT } from "@/components/i18n/I18nProvider";

export default function HeaderAuth() {
  const t = useT();
  const { data: session, status } = useSession();

  if (status === "loading") {
    // Placeholder keeps the header from jumping once the session resolves.
    return <span className="h-10 w-24 animate-pulse rounded-xl bg-white/5 motion-reduce:animate-none" aria-hidden="true" />;
  }

  if (!session?.user) {
    return (
      <Link href="/auth" className={buttonClass("primary")}>
        {t("Sign in")}
      </Link>
    );
  }

  const { name, email, image } = session.user;

  return <AccountMenu name={name} email={email} image={image} />;
}
