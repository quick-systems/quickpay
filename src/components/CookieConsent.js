"use client";

import Link from "next/link";

import { useCookieChoice } from "@/components/legal/useCookieChoice";
import { buttonClass, panelClass, textLinkClass } from "@/components/ui/styles";

export default function CookieConsent({ version = null }) {
  const { ready, choice, choose } = useCookieChoice(version);
  if (!ready || choice) return null;

  return (
    <div
      role="dialog"
      aria-label="Cookie choice"
      className={`fixed inset-x-4 bottom-4 z-[9998] mx-auto max-w-md ${panelClass} p-4 shadow-2xl shadow-black/60`}
    >
      <p className="text-sm font-medium text-white/70">
        We use essential cookies to keep you signed in. With your consent we also use Vercel Analytics to count visits.
        Nothing is loaded for analytics until you accept. See the{" "}
        <Link href="/cookies?lang=en" className={textLinkClass}>
          cookie policy
        </Link>
        .
      </p>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={() => choose(false)}
          className={buttonClass("primary")}
        >
          Reject analytics
        </button>
        <button
          type="button"
          onClick={() => choose(true)}
          className={buttonClass("primary")}
        >
          Accept analytics
        </button>
      </div>
    </div>
  );
}
