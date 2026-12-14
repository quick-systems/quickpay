"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";

import { buttonClass } from "@/components/ui/styles";
import { useT } from "@/components/i18n/I18nProvider";

export default function GetStartedButton() {
  const t = useT();
  const { data: session, status } = useSession();
  const href = session?.user ? "/dash" : "/auth";

  return (
    <Link href={href} className={buttonClass("primary", "lg")}>
      {status === "authenticated" ? t("Go to dashboard") : t("Get started")}
    </Link>
  );
}
