"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import AccountMenu from "@/components/dash/AccountMenu";

const NAV = [
  { href: "/dash", label: "Overview" },
  { href: "/dash/websites", label: "Websites" },
  { href: "/dash/sales", label: "Sales" },
  { href: "/dash/payouts", label: "Payouts" },
];

/**
 * Dashboard header. Sticks to the top and hides when you scroll down, comes
 * back the moment you scroll up - so navigation is always one small scroll
 * away without eating vertical space while reading. High z-index keeps the
 * account menu above page content.
 */
export default function DashHeader({ user }) {
  const [hidden, setHidden] = useState(false);
  const lastY = useRef(0);

  useEffect(() => {
    lastY.current = window.scrollY;

    const onScroll = () => {
      const y = window.scrollY;
      // Ignore jitter so a resting finger does not flicker the bar.
      if (Math.abs(y - lastY.current) < 6) return;
      // Hide going down (past the header height); reveal going up.
      setHidden(y > lastY.current && y > 80);
      lastY.current = y;
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={`sticky top-0 z-50 border-b border-white/10 bg-[#090013]/85 backdrop-blur-md transition-transform duration-300 ${
        hidden ? "-translate-y-full" : "translate-y-0"
      }`}
    >
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-6 py-4">
        <Link href="/" className="flex shrink-0 items-center gap-3">
          <Image src="/logo.webp" width={32} height={32} alt="quickpay logo" />
          <span className="hidden font-mono text-sm font-bold tracking-[0.2em] text-white sm:inline">
            quick<span className="text-[#b66dff]">pay</span>
          </span>
        </Link>

        <nav className="flex flex-1 items-center gap-1 overflow-x-auto">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold text-white/60 duration-200 hover:bg-white/5 hover:text-white"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="shrink-0">
          <AccountMenu name={user.name} email={user.email} image={user.image} />
        </div>
      </div>
    </header>
  );
}
