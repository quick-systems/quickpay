"use client";

import { signIn } from "next-auth/react";

import { buttonClass } from "@/components/ui/styles";

export default function ReconnectButton({ children = "Reconnect Discord", className }) {
  return (
    <button type="button" onClick={() => signIn("discord", { callbackUrl: "/dash" })} className={className || buttonClass("primary")}>
      {children}
    </button>
  );
}
