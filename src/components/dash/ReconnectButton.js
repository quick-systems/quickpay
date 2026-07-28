"use client";

import { signIn } from "next-auth/react";

/**
 * NextAuth's sign-in endpoint expects a POST with a CSRF token, so linking
 * straight to /api/auth/signin/discord fails with ?error=discord. signIn()
 * performs that POST properly.
 */
export default function ReconnectButton({ children = "Reconnect Discord", className }) {
  return (
    <button
      onClick={() => signIn("discord", { callbackUrl: "/dash" })}
      className={
        className ||
        "cursor-pointer rounded-xl bg-[#611aa8] px-4 py-2 text-sm font-bold text-white duration-200 hover:bg-[#7a2bcc]"
      }
    >
      {children}
    </button>
  );
}
