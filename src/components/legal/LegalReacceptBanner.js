"use client";

import { useState } from "react";

import { requestLegalAcceptance } from "@/lib/legal-client";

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
    <div role="status" className="mx-auto mb-6 flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/30 bg-amber-400/10 px-4 py-3">
      <p className="text-sm font-medium text-amber-100">
        We updated{" "}
        {documents.map((doc, index) => (
          <span key={doc.id}>
            {index > 0 ? (index === documents.length - 1 ? " and " : ", ") : ""}
            <a href={doc.url} target="_blank" rel="noopener noreferrer" className="font-bold underline underline-offset-2">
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
        className="cursor-pointer rounded-xl bg-amber-400 px-4 py-2 text-sm font-bold text-black transition-colors duration-200 hover:bg-amber-300 disabled:cursor-wait disabled:opacity-60"
      >
        {busy ? "Opening..." : "Review and accept"}
      </button>
    </div>
  );
}
