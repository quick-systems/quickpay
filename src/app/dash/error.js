"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function DashError({ error, reset }) {
  useEffect(() => {
    console.error("dashboard error:", error);
  }, [error]);

  return (
    <div role="alert" className="mx-auto max-w-lg rounded-2xl border border-white/10 bg-[#0d0a12] p-8 text-center sm:p-10">
      <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-red-500/25 bg-red-500/10 text-red-300" aria-hidden="true">
        <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M10 6v5m0 3h.01M8.3 3.3 2.2 14a2 2 0 0 0 1.7 3h12.2a2 2 0 0 0 1.7-3L11.7 3.3a2 2 0 0 0-3.4 0Z" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <h1 className="mt-5 text-lg font-bold text-white">This page could not load</h1>
      <p className="mx-auto mt-2 max-w-sm text-sm font-medium text-white/55">
        Something went wrong while loading your data. Nothing was changed. Try again, or go back to the overview.
      </p>
      {error?.digest && <p className="mt-3 font-mono text-[11px] text-white/35">Reference {error.digest}</p>}
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="cursor-pointer rounded-xl bg-[#611aa8] px-5 py-2.5 text-sm font-bold text-white outline-none duration-200 hover:bg-[#7a2bcc] focus-visible:ring-2 focus-visible:ring-[#b66dff]/60"
        >
          Try again
        </button>
        <Link
          href="/dash"
          className="rounded-xl border border-white/10 bg-white/5 px-5 py-2.5 text-sm font-bold text-white/80 outline-none duration-200 hover:border-[#b66dff]/40 hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]/50"
        >
          Back to overview
        </Link>
      </div>
    </div>
  );
}
