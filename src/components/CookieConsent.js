"use client";

import { useDismissibleNotice } from "@/lib/browser-state";
import Link from "next/link";

import { useCookieChoice } from "@/components/legal/useCookieChoice";

const KEY = "qp-cookie-consent";

export default function CookieConsent({ choice = false, version = null }) {
  return choice ? <CookieChoice version={version} /> : <CookieNotice />;
}

function CookieChoice({ version }) {
  const { ready, choice, choose } = useCookieChoice(version);
  if (!ready || choice) return null;

  return (
    <div
      role="dialog"
      aria-label="Cookie choice"
      className="fixed inset-x-4 bottom-4 z-[9998] mx-auto max-w-md rounded-2xl border border-white/10 bg-[#0d0a12] p-4 shadow-2xl"
    >
      <p className="text-sm font-medium text-white/70">
        We use essential cookies to keep you signed in. With your consent we also use Vercel Analytics to count visits.
        Nothing is loaded for analytics until you accept. See the{" "}
        <Link href="/cookies?lang=en" className="font-bold text-[#b66dff] hover:text-white">
          cookie policy
        </Link>
        .
      </p>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={() => choose(false)}
          className="cursor-pointer rounded-xl bg-[#611aa8] px-5 py-2 text-sm font-bold text-white duration-200 hover:bg-[#7a2bcc]"
        >
          Reject analytics
        </button>
        <button
          type="button"
          onClick={() => choose(true)}
          className="cursor-pointer rounded-xl bg-[#611aa8] px-5 py-2 text-sm font-bold text-white duration-200 hover:bg-[#7a2bcc]"
        >
          Accept analytics
        </button>
      </div>
    </div>
  );
}

function CookieNotice() {
  const [show, accept] = useDismissibleNotice(KEY);

  if (!show) return null;

  return (
    <div className="fixed inset-x-4 bottom-4 z-[9998] mx-auto max-w-md rounded-2xl border border-white/10 bg-[#0d0a12] p-4 shadow-2xl">
      <p className="text-sm font-medium text-white/70">
        We use essential cookies to keep you signed in and improve quickpay. See our{" "}
        <Link href="/privacy" className="font-bold text-[#b66dff] hover:text-white">
          privacy policy
        </Link>
        .
      </p>
      <div className="mt-3 flex justify-end">
        <button
          onClick={accept}
          className="cursor-pointer rounded-xl bg-[#611aa8] px-5 py-2 text-sm font-bold text-white duration-200 hover:bg-[#7a2bcc]"
        >
          Got it
        </button>
      </div>
    </div>
  );
}
