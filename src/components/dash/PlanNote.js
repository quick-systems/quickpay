"use client";

import Link from "next/link";

import { useT } from "@/components/i18n/I18nProvider";

// One line telling a seller which plan a feature comes with, and where to see plans. What they already have keeps
// working, so the copy passed in says what stays and what needs the plan.
export default function PlanNote({ children, className = "" }) {
  const t = useT();
  return (
    <p className={`text-sm text-qp-text-2 ${className}`}>
      {children}{" "}
      <Link href="/dash/account#plan" className="font-semibold text-qp-accent-text underline-offset-4 hover:underline">
        {t("See plans")}
      </Link>
    </p>
  );
}
