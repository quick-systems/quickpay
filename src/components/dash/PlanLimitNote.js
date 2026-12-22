"use client";

import Link from "next/link";

import { useT } from "@/components/i18n/I18nProvider";

const PLAN_CODES = new Set(["plan_limit", "plan_feature", "fair_use_limit"]);

/** Whether an API answer is a plan refusal that deserves an upgrade link rather than a plain error. */
export const isPlanRefusal = (data) => Boolean(data && PLAN_CODES.has(data.code));

/**
 * The server's plan message with a link to the usage page, where the seller sees every limit and the plans. Shown
 * only where an action was actually refused, never as a popup.
 */
export default function PlanLimitNote({ data }) {
  const t = useT();
  return (
    <span>
      {t.api(data?.message, "Something went wrong. Try again.")}{" "}
      {data?.code !== "fair_use_limit" && (
        <Link href="/dash/usage" className="whitespace-nowrap font-semibold underline underline-offset-2">
          {data?.upgrade?.name ? t("See what {plan} adds", { plan: data.upgrade.name }) : t("See plans")}
        </Link>
      )}
    </span>
  );
}
