"use client";

import { signIn } from "next-auth/react";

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
