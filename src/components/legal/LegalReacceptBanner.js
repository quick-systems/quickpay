"use client";

import { useState } from "react";

import { requestLegalAcceptance } from "@/lib/legal-client";
import { buttonClass } from "@/components/ui/styles";

export default function LegalReacceptBanner({ documents }) {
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
        We updated{" "}
        {documents.map((doc, index) => (
          <span key={doc.id}>
            {index > 0 ? (index === documents.length - 1 ? " and " : ", ") : ""}
            <a href={doc.url} target="_blank" rel="noopener noreferrer" className="rounded font-bold text-white underline decoration-white/30 underline-offset-4 outline-none transition-colors duration-200 hover:decoration-white focus-visible:ring-2 focus-visible:ring-[#b66dff]/60">
              {doc.title?.en ?? doc.id}
            </a>
          </span>
        ))}
        . Review and accept the new version to keep selling without interruptions.
      </p>
      <button
        type="button"
        onClick={review}
        disabled={busy}
        className={`shrink-0 ${buttonClass("secondary")}`}
      >
        {busy ? "Opening..." : "Review and accept"}
      </button>
    </div>
  );
}
