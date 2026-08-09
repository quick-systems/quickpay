"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";

export default function GetStartedButton() {
  const { data: session, status } = useSession();
  const href = session?.user ? "/dash" : "/auth";

  return (
    <Link
      href={href}
      className="shine rounded-xl bg-[#611aa8] px-6 py-3 text-sm font-bold text-white duration-200 hover:bg-[#7a2bcc]"
    >
      {status === "authenticated" ? "Go to dashboard" : "Get started"}
    </Link>
  );
}
