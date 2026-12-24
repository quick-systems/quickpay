import Image from "next/image";

import { prisma } from "@/lib/prisma";
import PayShell, { LockIcon, discordUrl, primaryLinkClass, secondaryLinkClass } from "@/components/pay/PayShell";
import PayRedirect from "@/components/pay/PayRedirect";
import { askedLocale } from "@/lib/buyer-locale";
import { legalLanguage, normaliseLocale } from "@/lib/locales";
import { payStrings, payText } from "@/lib/pay-i18n";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params, searchParams }) {
  const [{ id }, search] = await Promise.all([params, searchParams]);
  const { link } = await loadLink(id);
  return {
    title: payText(askedLocale(search) ?? link?.locale, "metaRedirect"),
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
      const guild = await prisma.guild.findUnique({ where: { id: link.guildId }, select: { ownerId: true, locale: true, owner: { select: { stripeAccountId: true } } } });
      const locale = normaliseLocale(guild?.locale);
      // A seller whose Stripe account is gone cannot be paid, so their open links lead nowhere.
      const unpayable = Boolean(guild?.owner) && !guild.owner.stripeAccountId;
      if (guild?.ownerId !== link.sellerId || unpayable) return { link: { ...link, locale, status: "EXPIRED" } };
      return { link: { ...link, locale } };
    }
    return { link: link ? { ...link, locale: "en" } : link };
  } catch (error) {
    console.error("could not load pay link:", error);
    return { failed: true };
  }
}

// The page speaks the server's language, or the one the buyer picks here (?lang=). Stripe's own page was opened by the
// bot in the server's language, so a picked one is asked for while this page is on the screen (see PayRedirect).
export default async function PayPage({ params, searchParams }) {
  const [{ id }, search] = await Promise.all([params, searchParams]);
  const { link, failed } = await loadLink(id);
  const asked = askedLocale(search);
  const locale = asked ?? link?.locale ?? "en";
  const t = payStrings(locale);

  if (failed) {
    return (
      <PayShell locale={locale}>
        <StateIcon kind="alert" />
        <h1 className="mt-6 text-2xl font-black text-white">{t("loadFailedTitle")}</h1>
        <p className="mt-3 text-sm font-medium leading-relaxed text-white/50">
          {t("loadFailedText")}
        </p>
        <a href={`/pay/${encodeURIComponent(id)}${asked ? `?lang=${asked}` : ""}`} className={`${primaryLinkClass} mt-8`}>
          {t("tryAgain")}
        </a>
      </PayShell>
    );
  }

  const target = link ? safeCheckoutUrl(link.url) : null;
  const expired = Boolean(link) && (link.status === "EXPIRED" || link.expiresAt <= new Date());

  if (!link || !target || expired) {
    return (
      <PayShell locale={locale}>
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
    <PayShell locale={locale}>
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

      <PayRedirect url={target} payLinkId={link.id} lang={asked} labels={{ redirecting: t("redirecting"), opening: t("openingStripe"), continue: t("continueToPayment") }} />

      <p className="mt-5 inline-flex items-center gap-1.5 text-xs font-medium text-white/40">
        <LockIcon />
        {t("processedByStripe")}
      </p>

      <BuyerNotice locale={locale} />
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
