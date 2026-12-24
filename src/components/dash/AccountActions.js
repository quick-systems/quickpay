"use client";

import { signOut } from "next-auth/react";
import { Button } from "@/components/ui/controls";
import { usePlanStripe } from "@/components/dash/PlanActions";
import { useT } from "@/components/i18n/I18nProvider";

/** Opens the seller's own Stripe dashboard, or Stripe's setup while no account is connected. */
export function StripeButton({ hasStripe, variant = "secondary" }) {
  const t = useT();
  const { busy, open } = usePlanStripe();
  return (
    <Button variant={variant} busy={Boolean(busy)} onClick={() => open("stripe", hasStripe ? "/api/stripe/dashboard" : "/api/stripe/connect")}>
      {hasStripe ? t("Open Stripe dashboard") : t("Connect Stripe")}
    </Button>
  );
}

export default function AccountActions({ hasStripe }) {
  const t = useT();
  return (
    <>
      <StripeButton hasStripe={hasStripe} />
      <Button onClick={() => signOut({ callbackUrl: "/" })}>{t("Sign out")}</Button>
    </>
  );
}
