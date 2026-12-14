"use client";

import Link from "next/link";
import { useEffect } from "react";

import { buttonClass, panelClass } from "@/components/ui/styles";
import { useT } from "@/components/i18n/I18nProvider";

export default function DashError({ error, retry, reset }) {
  const t = useT();
  useEffect(() => {
    console.error("dashboard error:", error);
  }, [error]);

  const digest = error instanceof Error ? error.digest : null;

  return (
    <div role="alert" className={`${panelClass} qp-dash-enter mx-auto max-w-lg p-6 text-center sm:p-10`}>
      <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-qp-control border border-red-500/25 bg-red-500/10 text-red-300" aria-hidden="true">
        <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M10 6v5m0 3h.01M8.3 3.3 2.2 14a2 2 0 0 0 1.7 3h12.2a2 2 0 0 0 1.7-3L11.7 3.3a2 2 0 0 0-3.4 0Z" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <h1 className="mt-5 text-lg font-semibold text-white">{t("This page could not load")}</h1>
      <p className="mx-auto mt-2 max-w-sm text-sm font-medium text-white/55">
        {t("Something went wrong while loading your data. Nothing was changed. Try again, or go back to the overview.")}
      </p>
      {digest && <p className="mt-3 font-mono text-[11px] text-white/35">{t("Reference {digest}", { digest })}</p>}
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <button type="button" onClick={() => (retry ?? reset)?.()} className={buttonClass("primary")}>
          {t("Try again")}
        </button>
        <Link href="/dash" className={buttonClass("secondary")}>
          {t("Back to overview")}
        </Link>
      </div>
    </div>
  );
}
