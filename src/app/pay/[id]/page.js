import Image from "next/image";

import { prisma } from "@/lib/prisma";
import PayShell, { LockIcon, discordUrl, primaryLinkClass, secondaryLinkClass } from "@/components/pay/PayShell";
import PayRedirect from "@/components/pay/PayRedirect";
import { legalPublished } from "@/lib/legal-flag";
import { htmlLang, legalLanguage, normaliseLocale } from "@/lib/locales";
import { payStrings, payText } from "@/lib/pay-i18n";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }) {
  const { id } = await params;
  const { link } = await loadLink(id);
  return {
    title: payText(link?.locale, "metaRedirect"),
    robots: { index: false, follow: false },
  };
}

function safeCheckoutUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return null;
    if (url.username || url.password) return null;
    const host = url.hostname.toLowerCase();
    return host === "stripe.com" || host.endsWith(".stripe.com") ? url.toString() : null;
  } catch {
    return null;
  }
}

async function loadLink(id) {
  if (typeof id !== "string" || id.length > 64) return { link: null };
  try {
    const link = await prisma.payLink.findUnique({
      where: { id },
      select: { id: true, url: true, expiresAt: true, status: true, productName: true, guildId: true, sellerId: true },
    });
    if (link?.guildId && link.sellerId) {
      const guild = await prisma.guild.findUnique({ where: { id: link.guildId }, select: { ownerId: true, locale: true } });
      const locale = normaliseLocale(guild?.locale);
      if (guild?.ownerId !== link.sellerId) return { link: { ...link, locale, status: "EXPIRED" } };
      return { link: { ...link, locale } };
    }
    return { link: link ? { ...link, locale: "en" } : link };
  } catch (error) {
    console.error("could not load pay link:", error);
    return { failed: true };
  }
}

export default async function PayPage({ params }) {
  const { id } = await params;
  const { link, failed } = await loadLink(id);
  const locale = link?.locale ?? "en";
  const t = payStrings(locale);

  if (failed) {
    return (
      <PayShell lang={htmlLang(locale)}>
        <StateIcon kind="alert" />
        <h1 className="mt-6 text-2xl font-black text-white">{t("loadFailedTitle")}</h1>
        <p className="mt-3 text-sm font-medium leading-relaxed text-white/50">
          {t("loadFailedText")}
        </p>
        <a href={`/pay/${encodeURIComponent(id)}`} className={`${primaryLinkClass} mt-8`}>
          {t("tryAgain")}
        </a>
      </PayShell>
    );
  }

  const target = link ? safeCheckoutUrl(link.url) : null;
  const expired = Boolean(link) && (link.status === "EXPIRED" || link.expiresAt <= new Date());

  if (!link || !target || expired) {
    return (
      <PayShell lang={htmlLang(locale)}>
        <StateIcon kind={expired ? "clock" : "alert"} />
        <h1 className="mt-6 text-2xl font-black text-white">
          {expired ? t("expiredLinkTitle") : t("invalidLinkTitle")}
        </h1>
        <p className="mt-3 text-sm font-medium leading-relaxed text-white/50">
          {t("noChargeBefore")} <span className="font-mono text-white/80">/buy</span> {t("noChargeAfter")}
        </p>
        <a href={discordUrl(link?.guildId)} className={`${secondaryLinkClass} mt-8`}>
          {t("openDiscord")}
        </a>
      </PayShell>
    );
  }

  return (
    <PayShell lang={htmlLang(locale)}>
      <noscript>
        <meta httpEquiv="refresh" content={`0;url=${target}`} />
      </noscript>

      <div className="relative mx-auto h-20 w-20">
        <span
          aria-hidden="true"
          className="qp-pay-orbit qp-pay-ring-arc absolute inset-0 rounded-full"
        />
        <span className="qp-pay-pop absolute inset-[7px] flex items-center justify-center rounded-full bg-[#b66dff]/10">
          <Image src="/logo.webp" width={44} height={44} alt="quickpay" priority />
        </span>
      </div>

      <p className="mt-6 font-mono text-[10px] tracking-[0.25em] text-white/40">{t("secureCheckout")}</p>
      <h1 className="mt-3 text-2xl font-black text-white">{t("takingYou")}</h1>
      {link.productName && (
        <p className="mt-3 break-words text-sm font-medium text-white/50">
          {t("payingFor")} <span className="font-bold text-white">{link.productName}</span>
        </p>
      )}

      {link.status === "CANCELED" && (
        <p className="mt-5 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm font-medium text-white/60">
          {t("canceledEarlier")}
        </p>
      )}

      <PayRedirect url={target} labels={{ redirecting: t("redirecting"), opening: t("openingStripe"), continue: t("continueToPayment") }} />

      <p className="mt-5 inline-flex items-center gap-1.5 text-xs font-medium text-white/40">
        <LockIcon />
        {t("processedByStripe")}
      </p>

      {legalPublished() && <BuyerNotice locale={locale} />}
    </PayShell>
  );
}

function BuyerNotice({ locale }) {
  const t = payStrings(locale);
  const lang = legalLanguage(locale);
  return (
    <p className="mt-4 text-xs font-medium leading-relaxed text-white/40">
      {t("noticeBefore")}{" "}
      <a href={`/terms?lang=${lang}`} target="_blank" rel="noreferrer" className="font-bold text-white/60 underline hover:text-white">
        {t("noticeTerms")}
      </a>{" "}
      {t("noticeAnd")}{" "}
      <a href={`/privacy?lang=${lang}`} target="_blank" rel="noreferrer" className="font-bold text-white/60 underline hover:text-white">
        {t("noticePrivacy")}
      </a>
      .
    </p>
  );
}

function StateIcon({ kind }) {
  return (
    <span
      aria-hidden="true"
      className="qp-pay-pop mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-white/10 bg-white/5 text-white/40"
    >
      <svg viewBox="0 0 24 24" fill="none" className="h-7 w-7">
        <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.8" />
        {kind === "clock" ? (
          <path d="M12 7.5V12l3 2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        ) : (
          <path d="M12 7.5v5M12 16v.01" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        )}
      </svg>
    </span>
  );
}
