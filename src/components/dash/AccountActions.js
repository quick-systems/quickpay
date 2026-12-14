"use client";

import { signOut } from "next-auth/react";
import { Button } from "@/components/ui/controls";
import { usePlanStripe } from "@/components/dash/PlanActions";
import { useT } from "@/components/i18n/I18nProvider";

export default function AccountActions({ hasStripe }) {
  const t = useT();
  const { busy, open } = usePlanStripe();

  return (
    <div className="flex flex-wrap gap-3">
      <Button
        variant={hasStripe ? "secondary" : "primary"}
        busy={Boolean(busy)}
        onClick={() => open("stripe", hasStripe ? "/api/stripe/dashboard" : "/api/stripe/connect")}
      >
        {hasStripe ? t("Manage on Stripe") : t("Connect Stripe")}
      </Button>
      <Button variant="ghost" onClick={() => signOut({ callbackUrl: "/" })}>
        {t("Sign out")}
      </Button>
    </div>
  );
}
