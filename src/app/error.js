"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function Error({ error, reset }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <p className="font-mono text-xs tracking-[0.3em] text-[#b66dff]">SOMETHING BROKE</p>
      <h1 className="mt-4 text-3xl font-black text-white">This page hit an error</h1>
      <p className="mt-3 max-w-sm text-base font-medium text-white/40">
        Try again, or head back and start over.
      </p>
      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <button
          onClick={() => reset()}
          className="cursor-pointer rounded-xl bg-[#611aa8] px-6 py-3 text-sm font-bold text-white duration-200 hover:bg-[#7a2bcc]"
        >
          Try again
        </button>
        <Link
          href="/"
          className="rounded-xl border border-white/10 bg-[#0d0a12] px-6 py-3 text-sm font-bold text-white/80 duration-200 hover:border-[#b66dff]/40 hover:text-white"
        >
          Back to homepage
        </Link>
      </div>
    </div>
  );
}
