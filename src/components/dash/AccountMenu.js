"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { signOut } from "next-auth/react";

/**
 * Avatar + name in the dashboard header, with sign out tucked behind it rather
 * than sitting in the top bar competing with the navigation.
 */
const DEFAULT_LINKS = [
  { href: "/dash", label: "Dashboard" },
  { href: "/dash/payouts", label: "Payouts" },
  { href: "/dash/account", label: "Account" },
  { href: "/", label: "Homepage" },
];

export default function AccountMenu({ name, email, image, links = DEFAULT_LINKS }) {
  const [open, setOpen] = useState(false);
  const container = useRef(null);

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event) => {
      if (!container.current?.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => {
      if (event.key === "Escape") setOpen(false);
    };

    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const initials = (name || "?")
    .split(" ")
    .map((word) => word[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <div ref={container} className="relative">
      <button
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex cursor-pointer items-center gap-2 rounded-xl border border-white/10 bg-[#0d0a12] py-1.5 pl-1.5 pr-3 duration-200 hover:border-[#b66dff]/40"
      >
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={image} alt="" width={28} height={28} className="h-7 w-7 rounded-full object-cover" />
        ) : (
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-[10px] font-black text-white/60">
            {initials}
          </span>
        )}
        <span className="hidden max-w-32 truncate text-sm font-bold text-white sm:inline">{name}</span>
      </button>

      <div
        role="menu"
        className={`absolute right-0 top-[calc(100%+8px)] z-50 w-56 origin-top-right rounded-xl border border-white/10 bg-[#0d0a12] p-1 duration-200 ${
          open ? "pointer-events-auto scale-100 opacity-100" : "pointer-events-none scale-95 opacity-0"
        }`}
      >
        <div className="border-b border-white/5 px-3 py-3">
          <p className="truncate text-sm font-bold text-white">{name}</p>
          {email && <p className="mt-0.5 truncate text-xs font-medium text-white/40">{email}</p>}
        </div>

        {links.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            onClick={() => setOpen(false)}
            className="block rounded-lg px-3 py-2 text-sm font-semibold text-white/70 duration-200 hover:bg-white/5 hover:text-white"
          >
            {link.label}
          </Link>
        ))}
        <button
          onClick={() => signOut({ callbackUrl: "/" })}
          className="block w-full cursor-pointer rounded-lg px-3 py-2 text-left text-sm font-semibold text-white/70 duration-200 hover:bg-white/5 hover:text-red-400"
        >
          Sign out
        </button>
      </div>
    </div>
  );
}
