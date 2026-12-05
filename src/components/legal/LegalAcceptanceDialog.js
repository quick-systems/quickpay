"use client";

import { useEffect, useRef, useState } from "react";

import { LEGAL_ACCEPTANCE_EVENT } from "@/lib/legal-client";

export default function LegalAcceptanceDialog() {
  const [pending, setPending] = useState(null);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const current = useRef(null);

  useEffect(() => {
    const onRequest = (event) => {
      event.preventDefault();
      current.current?.resolve(false);
      current.current = { documents: event.detail.documents, resolve: event.detail.resolve };
      setPending(current.current);
      setAgreed(false);
      setMessage("");
    };
    window.addEventListener(LEGAL_ACCEPTANCE_EVENT, onRequest);
    return () => window.removeEventListener(LEGAL_ACCEPTANCE_EVENT, onRequest);
  }, []);

  if (!pending) return null;

  const close = (result) => {
    pending.resolve(result);
    current.current = null;
    setPending(null);
    setBusy(false);
  };

  const accept = async () => {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/legal/accept", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ documents: pending.documents.map(({ id, version }) => ({ id, version })) }),
      });
      const data = await response.json().catch(() => null);
      if (response.ok) return close(true);
      if (data?.code === "legal_version_changed" && Array.isArray(data.documents)) {
        current.current = { ...pending, documents: data.documents };
        setPending(current.current);
        setAgreed(false);
      }
      setMessage(data?.message || "Could not save your acceptance. Try again.");
    } catch {
      setMessage("Could not save your acceptance. Try again.");
    }
    setBusy(false);
  };

  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/70 px-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="legal-acceptance-title"
        className="w-full max-w-md rounded-2xl border border-white/10 bg-[#0d0a12] p-6 shadow-2xl"
      >
        <h2 id="legal-acceptance-title" className="text-lg font-black text-white">
          Accept the current terms
        </h2>
        <p className="mt-2 text-sm font-medium text-white/60">
          Before you continue, read and accept these documents. Reading, exporting your data and deleting your account never
          need this.
        </p>
        <ul className="mt-4 flex flex-col gap-2">
          {pending.documents.map((doc) => (
            <li key={doc.id} className="flex flex-wrap items-center justify-between gap-2 text-sm font-medium text-white/80">
              <span>
                {doc.title?.en ?? doc.id} <span className="font-mono text-xs text-white/40">({doc.version})</span>
              </span>
              <span className="flex gap-3">
                <a href={`${doc.url}?lang=en`} target="_blank" rel="noreferrer" className="font-bold text-[#b66dff] hover:text-white">
                  English
                </a>
                <a href={`${doc.url}?lang=pl`} target="_blank" rel="noreferrer" className="font-bold text-[#b66dff] hover:text-white">
                  Polski
                </a>
              </span>
            </li>
          ))}
        </ul>
        <label className="mt-5 flex cursor-pointer items-start gap-3 text-sm font-medium text-white/70">
          <input
            type="checkbox"
            checked={agreed}
            onChange={(event) => setAgreed(event.target.checked)}
            className="mt-0.5 h-4 w-4 accent-[#611aa8]"
          />
          I have read and accept these documents.
        </label>
        {message && (
          <p role="alert" className="mt-3 text-sm font-medium text-red-300">
            {message}
          </p>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => close(false)}
            className="cursor-pointer rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm font-bold text-white/80 duration-200 hover:text-white"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!agreed || busy}
            onClick={accept}
            className="cursor-pointer rounded-xl bg-[#611aa8] px-4 py-2 text-sm font-bold text-white duration-200 hover:bg-[#7a2bcc] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? "Saving..." : "Accept and continue"}
          </button>
        </div>
      </div>
    </div>
  );
}
