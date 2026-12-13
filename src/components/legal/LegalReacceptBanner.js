"use client";

import { useState } from "react";

import { requestLegalAcceptance } from "@/lib/legal-client";
import { useT } from "@/components/i18n/I18nProvider";

export default function LegalReacceptBanner({ documents }) {
  const t = useT();
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  if (done || !Array.isArray(documents) || documents.length === 0) return null;

  const review = async () => {
    setBusy(true);
    const accepted = await requestLegalAcceptance(documents);
    setBusy(false);
    if (accepted) setDone(true);
  };

  return (
    <div role="status" className="mx-auto mb-6 flex w-full max-w-6xl flex-col gap-3 rounded-xl border border-amber-400/30 bg-amber-400/[0.06] p-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="min-w-0 text-sm font-medium text-white/70">
        {t("We updated")}{" "}
        {documents.map((doc, index) => (
          <span key={doc.id}>
            {index > 0 ? (index === documents.length - 1 ? ` ${t("and")} ` : ", ") : ""}
            <a href={doc.url} target="_blank" rel="noopener noreferrer" className="rounded font-bold text-white underline decoration-white/30 underline-offset-4 outline-none transition-colors duration-200 hover:decoration-white focus-visible:ring-2 focus-visible:ring-[#b66dff]/60">
              {doc.title?.[t.lang] ?? doc.title?.en ?? doc.id}
            </a>
          </span>
        ))}
        {t(". Review and accept the new version to keep selling without interruptions.")}
      </p>
      <button
        type="button"
        onClick={review}
        disabled={busy}
        className="shrink-0 inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap font-bold transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 outline-none focus-visible:ring-2 focus-visible:ring-[#b66dff]/60 focus-visible:ring-offset-2 focus-visible:ring-offset-black rounded-xl px-4 py-2.5 text-sm border border-white/10 bg-white/5 text-white/80 hover:border-[#b66dff]/40 hover:text-white"
      >
        {busy ? t("Opening...") : t("Review and accept")}
      </button>
    </div>
  );
}
