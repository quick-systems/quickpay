"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";

import { buttonClass } from "@/components/ui/styles";

export default function GetStartedButton() {
  const { data: session, status } = useSession();
  const href = session?.user ? "/dash" : "/auth";

  return (
    <Link href={href} className={buttonClass("primary", "lg")}>
      {status === "authenticated" ? "Go to dashboard" : "Get started"}
    </Link>
  );
}
