"use client";

import { useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { signIn, useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { safeCallbackPath } from "@/lib/origin";
import { buttonClass, panelClass } from "@/components/ui/styles";
import { useT } from "@/components/i18n/I18nProvider";

export default function SignInClient() {
  const t = useT();
  const { data: session } = useSession();
  const router = useRouter();
  const params = useSearchParams();
  const error = params.get("error");
  const callbackUrl = safeCallbackPath(params.get("callbackUrl"));

  useEffect(() => {
    if (session) router.push(callbackUrl);
  }, [session, router, callbackUrl]);

  return (
    <div className="flex min-h-screen items-center justify-center px-6">
      <div className={`rise w-full max-w-sm ${panelClass} p-8 text-center`}>
        <Link href="/" className="inline-flex rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-[#b66dff]/60">
          <Image src="/logo.webp" width={56} height={56} alt="quickpay logo" />
        </Link>

        <h1 className="mt-6 text-2xl font-black text-white">{t("Sign in to quickpay")}</h1>
        <p className="mt-2 text-sm font-medium text-white/50">
          {t("Your shops, orders and payouts sit behind your Discord account.")}
        </p>

        {error && (
          <p role="alert" className="mt-6 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-medium text-red-300">
            {t("Sign in failed: {error}", { error: <span className="font-bold">{error}</span> })}
          </p>
        )}

        <button type="button" onClick={() => signIn("discord", { callbackUrl })} className={`mt-8 w-full ${buttonClass("primary", "lg")}`}>
          {t("Continue with Discord")}
        </button>

        <Link href="/" className={`mt-3 ${buttonClass("ghost")}`}>
          {t("Back to homepage")}
        </Link>
      </div>
    </div>
  );
}
