"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";

import AccountMenu from "@/components/dash/AccountMenu";

/**
 * Homepage action. Signed out it invites you in; signed in it is the same
 * avatar menu the dashboard header uses, so the two never look like different
 * accounts.
 */
export default function HeaderAuth() {
  const { data: session, status } = useSession();

  if (status === "loading") {
    // Placeholder keeps the header from jumping once the session resolves.
    return <span className="h-9 w-24 animate-pulse rounded-xl bg-white/5" aria-hidden="true" />;
  }

  if (!session?.user) {
    return (
      <Link
        href="/auth"
        className="rounded-xl bg-[#611aa8] px-4 py-2 text-sm font-bold text-white duration-200 hover:bg-[#7a2bcc]"
      >
        Sign in
      </Link>
    );
  }

  const { name, email, image } = session.user;

  return <AccountMenu name={name} email={email} image={image} />;
}
