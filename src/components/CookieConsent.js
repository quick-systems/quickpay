"use client";

import { useDismissibleNotice } from "@/lib/browser-state";
import Link from "next/link";

const KEY = "qp-cookie-consent";

/** Minimal cookie notice. quickpay only uses essential (sign-in) cookies. */
export default function CookieConsent() {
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
