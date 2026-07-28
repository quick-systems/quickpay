"use client";

import { useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { signIn, useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";

export default function SignInClient() {
  const { data: session } = useSession();
  const router = useRouter();
  const params = useSearchParams();
  const error = params.get("error");
  // Set by the middleware so a bounced visitor returns where they were going.
  const callbackUrl = params.get("callbackUrl") || "/dash";

  useEffect(() => {
    if (session) router.push(callbackUrl);
  }, [session, router, callbackUrl]);

  return (
    <div className="flex min-h-screen items-center justify-center px-6">
      <div className="rise w-full max-w-sm rounded-2xl border border-white/10 bg-[#0d0a12] p-8 text-center">
        <Link href="/" className="inline-flex">
          <Image src="/logo.webp" width={56} height={56} alt="quickpay logo" />
        </Link>

        <h1 className="mt-6 text-2xl font-black text-white">Sign in to quickpay</h1>
        <p className="mt-2 text-sm font-medium text-white/50">
          Your shops, orders and payouts sit behind your Discord account.
        </p>

        {error && (
          <p className="mt-6 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-medium text-red-400">
            Sign in failed: <span className="font-bold">{error}</span>
          </p>
        )}

        <button
          onClick={() => signIn("discord", { callbackUrl })}
          className="mt-8 w-full cursor-pointer rounded-xl bg-[#611aa8] px-4 py-3 text-sm font-bold text-white duration-200 hover:bg-[#7a2bcc]"
        >
          Continue with Discord
        </button>

        <Link
          href="/"
          className="mt-4 inline-flex text-sm font-bold text-white/40 duration-200 hover:text-white"
        >
          Back to homepage
        </Link>
      </div>
    </div>
  );
}
