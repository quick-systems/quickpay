"use client";

import { signIn } from "next-auth/react";

import { buttonClass } from "@/components/ui/styles";
import { useT } from "@/components/i18n/I18nProvider";

export default function ReconnectButton({ children, className }) {
  const t = useT();
  return (
    <button type="button" onClick={() => signIn("discord", { callbackUrl: "/dash" })} className={className || buttonClass("primary")}>
      {children ?? t("Reconnect Discord")}
    </button>
  );
}
