"use client";

import Link from "next/link";
import { useEffect } from "react";

import { buttonClass } from "@/components/ui/styles";

export default function Error({ error, reset }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <p className="font-mono text-xs tracking-[0.3em] text-[#b66dff]">SOMETHING BROKE</p>
      <h1 className="mt-4 text-3xl font-black text-white">This page hit an error</h1>
      <p className="mt-3 max-w-sm text-base font-medium text-white/50">
        Try again, or head back and start over.
      </p>
      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <button type="button" onClick={() => reset()} className={buttonClass("primary", "lg")}>
          Try again
        </button>
        <Link href="/" className={buttonClass("secondary", "lg")}>
          Back to homepage
        </Link>
      </div>
    </div>
  );
}
