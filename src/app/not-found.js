import Link from "next/link";
import Image from "next/image";

import { buttonClass } from "@/components/ui/styles";
import { getBilingualT } from "@/lib/i18n-server";

// Rendered on the server, so the message is there without JavaScript and a crawler reads it with the 404 status
// (Next.js adds the noindex tag itself). The entrance is a CSS animation that reduced motion turns off.
export default async function NotFound() {
  const t = await getBilingualT();
  return (
    <div className="lp flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <div className="lp-fade-up flex flex-col items-center">
        <Image src="/logo.webp" width={80} height={80} alt={t("quickpay logo")} />
        <p className="mt-8 font-mono text-xs tracking-[0.3em] text-[#b66dff]">ERROR 404</p>
        <h1 className="mt-4 text-3xl font-black text-white">{t("This page does not exist")}</h1>
        <p className="mt-3 max-w-sm text-base font-medium text-white/50">{t("The link may be outdated, or the page moved somewhere else.")}</p>

        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Link href="/" className={buttonClass("primary", "lg")}>
            {t("Back to homepage")}
          </Link>
          <Link href="/dash" className={buttonClass("secondary", "lg")}>
            {t("Open dashboard")}
          </Link>
        </div>
      </div>
    </div>
  );
}
