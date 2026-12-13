"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";

import { buttonClass } from "@/components/ui/styles";

export default function NotFound() {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setMounted(true), 60);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <div
        className={`flex flex-col items-center transition-[opacity,transform] duration-500 motion-reduce:transition-none ${
          mounted ? "translate-y-0 opacity-100" : "translate-y-3 opacity-0"
        }`}
      >
        <Image src="/logo.webp" width={80} height={80} alt="quickpay logo" />
        <p className="mt-8 font-mono text-xs tracking-[0.3em] text-[#b66dff]">ERROR 404</p>
        <h1 className="mt-4 text-3xl font-black text-white">This page does not exist</h1>
        <p className="mt-3 max-w-sm text-base font-medium text-white/50">
          The link may be outdated, or the page moved somewhere else.
        </p>

        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Link href="/" className={buttonClass("primary", "lg")}>
            Back to homepage
          </Link>
          <Link href="/dash" className={buttonClass("secondary", "lg")}>
            Open dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
