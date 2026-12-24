"use client";

import { signIn } from "next-auth/react";

import { buttonClass } from "@/components/ui/styles";
import { useT } from "@/components/i18n/I18nProvider";

export default function ReconnectButton({ variant = "primary" }) {
  const t = useT();
  return (
    <button type="button" onClick={() => signIn("discord", { callbackUrl: window.location.pathname })} className={buttonClass(variant)}>
      {t("Reconnect Discord")}
    </button>
  );
}
