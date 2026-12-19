"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";

import { ArrowIcon } from "@/components/home/ui";
import { useT } from "@/components/i18n/I18nProvider";

/** The landing page's main call to action: sign in with Discord, or the dashboard when already signed in. */
export default function GetStartedButton({ size = "lg", variant = "primary", className = "" }) {
  const t = useT();
  const { data: session, status } = useSession();
  const signedIn = status === "authenticated" && Boolean(session?.user);

  return (
    <Link href={signedIn ? "/dash" : "/auth"} className={`lp-btn lp-btn-${variant} lp-btn-${size} ${className}`}>
      {signedIn ? t("Go to dashboard") : t("Start selling for free")}
      <ArrowIcon />
    </Link>
  );
}
