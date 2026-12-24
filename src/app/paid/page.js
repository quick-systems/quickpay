import PayShell, { discordUrl, primaryLinkClass } from "@/components/pay/PayShell";
import CloseTabButton from "@/components/pay/CloseTabButton";
import { askedLocale } from "@/lib/buyer-locale";
import { DEFAULT_LOCALE } from "@/lib/locales";
import { payStrings } from "@/lib/pay-i18n";

const TITLES = {
  paid: "paidTitle",
  canceled: "canceledTitle",
  expired: "expiredTitle",
};

function readState(params) {
  if (params.expired === "1") return "expired";
  if (params.canceled === "1") return "canceled";
  return "paid";
}

export async function generateMetadata({ searchParams }) {
  const params = (await searchParams) || {};
  return {
    title: payStrings(askedLocale(params))(TITLES[readState(params)]),
    robots: { index: false, follow: false },
  };
}

export default async function PaidPage({ searchParams }) {
  const params = (await searchParams) || {};
  const state = readState(params);
  const guild = typeof params.guild === "string" ? params.guild : null;
  const discord = discordUrl(guild);
  const locale = askedLocale(params) ?? DEFAULT_LOCALE;
  const t = payStrings(locale);

  if (state === "paid") {
    return (
      <PayShell locale={locale}>
        <SuccessMark />
        <h1 className="mt-6 text-2xl font-black text-white">{t(TITLES.paid)}</h1>
        <p className="mt-3 text-sm font-medium leading-relaxed text-white/50">
          {t("paidText")}
        </p>

        <div className="mt-6 flex items-center gap-3 rounded-xl border border-[#b66dff]/30 bg-[#b66dff]/[0.06] px-4 py-3 text-left">
          <DiscordIcon className="h-5 w-5 shrink-0 text-[#b66dff]" />
          <p className="text-sm font-bold text-white">{t("closeTabHint")}</p>
        </div>

        <div className="mt-6 flex flex-col gap-3">
          <a href={discord} className={primaryLinkClass}>
            <DiscordIcon className="h-4 w-4" />
            {t("openDiscord")}
          </a>
          <CloseTabButton labels={{ close: t("closeTab"), kept: t("keptOpen") }} />
        </div>
      </PayShell>
    );
  }

  return (
    <PayShell locale={locale}>
      <MutedMark />
      <h1 className="mt-6 text-2xl font-black text-white">{t(TITLES[state])}</h1>
      <p className="mt-3 text-sm font-bold text-white/80">{t("noCharge")}</p>
      <p className="mt-1 text-sm font-medium leading-relaxed text-white/50">
        {t("runBuyBefore")} <span className="font-mono text-white/80">/buy</span> {t("runBuyAfter")}
      </p>
      <a href={discord} className={`${primaryLinkClass} mt-8`}>
        <DiscordIcon className="h-4 w-4" />
        {t("openDiscord")}
      </a>
    </PayShell>
  );
}

function SuccessMark() {
  return (
    <span className="qp-pay-pop mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-emerald-400/10" aria-hidden="true">
      <svg viewBox="0 0 48 48" fill="none" className="h-14 w-14 text-emerald-300">
        <circle className="qp-pay-ring" pathLength="1" cx="24" cy="24" r="20" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" transform="rotate(-90 24 24)" />
        <path className="qp-pay-check" pathLength="1" d="M15.5 24.5l6 6 11-12" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

function MutedMark() {
  return (
    <span
      className="qp-pay-pop mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-white/10 bg-white/5 text-white/40"
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" fill="none" className="h-6 w-6">
        <path d="M7 7l10 10M17 7L7 17" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
    </span>
  );
}

function DiscordIcon({ className }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M20.32 4.37A19.8 19.8 0 0 0 15.39 2.8a13.9 13.9 0 0 0-.63 1.3 18.4 18.4 0 0 0-5.52 0 13.4 13.4 0 0 0-.64-1.3 19.7 19.7 0 0 0-4.93 1.53C.54 9.04-.32 13.58.1 18.06a19.9 19.9 0 0 0 6.04 3.05c.49-.66.92-1.36 1.29-2.1a12.9 12.9 0 0 1-2.03-.97c.17-.12.34-.25.5-.38a14.2 14.2 0 0 0 12.2 0c.16.13.33.26.5.38-.65.38-1.33.71-2.04.97.37.74.8 1.44 1.29 2.1a19.8 19.8 0 0 0 6.05-3.05c.5-5.18-.85-9.68-3.58-13.69ZM8.02 15.33c-1.18 0-2.16-1.09-2.16-2.42s.95-2.42 2.16-2.42c1.21 0 2.18 1.1 2.16 2.42 0 1.33-.95 2.42-2.16 2.42Zm7.96 0c-1.18 0-2.16-1.09-2.16-2.42s.95-2.42 2.16-2.42c1.21 0 2.18 1.1 2.16 2.42 0 1.33-.95 2.42-2.16 2.42Z" />
    </svg>
  );
}
