import Image from "next/image";
import Link from "next/link";

import GetStartedButton from "@/components/GetStartedButton";
import PricingPlans from "@/components/PricingPlans";
import StatsStrip from "@/components/StatsStrip";
import SiteNav from "@/components/home/SiteNav";
import HeroStage from "@/components/home/HeroStage";
import ProductShowcase from "@/components/home/ProductShowcase";
import Journey from "@/components/home/Journey";
import EarnExplorer from "@/components/home/EarnExplorer";
import DevShowcase from "@/components/home/DevShowcase";
import QuickshopShowcase from "@/components/home/QuickshopShowcase";
import ScrollReveal from "@/components/home/ScrollReveal";
import { FinalCta, FirstSale, MethodsBand, MoneyFlow, SectionHeading } from "@/components/home/Sections";
import LanguageSwitch from "@/components/i18n/LanguageSwitch";
import { I18nProvider } from "@/components/i18n/I18nProvider";
import PolishProvider from "@/components/i18n/PolishProvider";
import SiteProvider from "@/components/i18n/SiteProvider";
import { planCatalog } from "@/lib/plans";
import { planCards } from "@/lib/plan-view";
import { getSiteLang, getT } from "@/lib/i18n-server";
import { normaliseSiteLang, SITE_LANGS } from "@/lib/site-lang";
import { htmlLang } from "@/lib/locales";

const SUPPORT_URL = "https://discord.gg/HJJtYx3jJT";
// Shared with quickshop: shows whether quickpay, its API and checkout are up.
const STATUS_URL = "https://status.kotelek.dev";

const PLANS = planCatalog();

const footerLinkClass =
  "rounded text-sm font-medium text-white/40 outline-none transition-colors duration-200 hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]/60";

// Every language has its own address, /?lang=xx, so search engines can list each one; plain / follows the visitor.
const LANGUAGE_ALTERNATES = Object.freeze({ ...Object.fromEntries(SITE_LANGS.map((code) => [htmlLang(code), `/?lang=${code}`])), "x-default": "/" });

export async function generateMetadata({ searchParams }) {
  const [t, query] = await Promise.all([getT(), searchParams]);
  const asked = normaliseSiteLang(Array.isArray(query?.lang) ? query.lang[0] : query?.lang);
  const alternates = { canonical: asked ? `/?lang=${asked}` : "/", languages: LANGUAGE_ALTERNATES };
  if (t.lang === "en") return { alternates };
  return {
    alternates,
    title: { absolute: t("quickpay - payments for Discord servers and websites") },
    description: t("quickpay is the payment layer for Discord servers and websites. Sellers connect their own Stripe account, take payments through website checkout buttons or the Discord bot, and get paid out automatically. Free to start, a small fee per sale."),
  };
}

export default async function Home() {
  const [lang, t] = await Promise.all([getSiteLang(), getT()]);
  // The legal documents are in English and Polish; every other language links to the English ones.
  const legalLang = lang === "pl" ? "pl" : "en";
  const Provider = lang === "pl" ? PolishProvider : lang === "en" ? I18nProvider : SiteProvider;

  return (
    <Provider key={lang} lang={lang}>
      <div className="lp relative min-h-screen overflow-x-clip bg-black">
        <SiteNav />
        <ScrollReveal />

        <main>
          {/* Hero: two lines, one action, and the product doing the talking. */}
          <section className="relative overflow-hidden pb-12 pt-24 sm:pt-28 lg:pb-16">
            <div className="lp-aurora" aria-hidden="true">
              <span className="left-[18%] top-[-12%] h-[30rem] w-[40rem] bg-[#8b3dff]/45" />
              <span className="right-[6%] top-[22%] h-[24rem] w-[26rem] bg-[#6d6cff]/25" />
              <span className="left-[2%] top-[40%] h-[20rem] w-[24rem] bg-[#e879f9]/15" />
            </div>
            <div className="lp-grid" aria-hidden="true" />
            <div className="lp-horizon top-[58%]" aria-hidden="true" />

            <div className="lp-hero-out relative mx-auto flex max-w-6xl flex-col items-center px-5 text-center sm:px-6">
              {/* Who it is for, before what it does. */}
              <p className="lp-fade-up mb-6 inline-flex max-w-full items-center gap-2 rounded-[1.1rem] border border-white/10 bg-white/[0.04] py-1 pl-2.5 pr-3.5 text-left text-[12.5px] font-medium leading-snug text-white/70 backdrop-blur-sm sm:mb-7 sm:rounded-full" style={{ "--i": 0 }}>
                <span className="lp-live-dot shrink-0" aria-hidden="true" />
                <span className="min-w-0">{t("For Discord servers, creators and stores")}</span>
              </p>
              <h1 className="lp-h1 lp-h1-hero">
                <span className="lp-line">
                  <span className="lp-ink" style={{ "--i": 0 }}>
                    {t("Sell everywhere.")}
                  </span>
                </span>
                <span className="lp-line">
                  <span className="lp-ink-violet" style={{ "--i": 1 }}>
                    {t("Get paid directly.")}
                  </span>
                </span>
              </h1>
              <p className="lp-lead lp-fade-up mt-5 max-w-2xl" style={{ "--i": 2 }}>
                {t("Discord stores, website checkout and product pages. Paid into your Stripe account, delivered automatically.")}
              </p>
              <div className="lp-fade-up mt-7 flex w-full flex-col items-center justify-center gap-3 sm:w-auto sm:flex-row" style={{ "--i": 3 }}>
                <GetStartedButton className="w-full sm:w-auto" />
                <Link href="#product" className="lp-btn lp-btn-ghost lp-btn-lg w-full sm:w-auto">
                  {t("Explore quickpay")}
                </Link>
              </div>
            </div>

            <div className="lp-stage-in relative mt-8 px-5 sm:mt-8 sm:px-6">
              <div className="lp-tilt">
                <HeroStage />
              </div>
            </div>
          </section>

          <div className="mx-auto max-w-6xl px-5 sm:px-6">
            <StatsStrip />
          </div>

          {/* The product, hands on. */}
          <section id="product" className="lp-section scroll-mt-16">
            <SectionHeading eyebrow={t("Try it")} title={t("Checkout, right where they are.")} lead={t("Two real flows. Click through them, nothing is charged.")} className="px-5 sm:px-6" />
            <div className="lp-reveal-scale mx-auto mt-14 max-w-6xl px-5 sm:px-6">
              <ProductShowcase />
            </div>
          </section>

          {/* The life of a sale, told by scrolling. */}
          <section id="journey" className="relative scroll-mt-16 border-t border-white/[0.06] pt-[clamp(4.25rem,13vw,10.5rem)] pb-[clamp(4.25rem,8vw,6rem)] lg:pb-0 lg:pt-[clamp(5rem,8vw,7.5rem)]">
            <SectionHeading eyebrow={t("How it works")} title={t("The life of a sale")} lead={t("Follow one sale from the first click to delivery.")} className="px-5 sm:px-6" />
            <div className="mt-16 lg:mt-0">
              <Journey />
            </div>
          </section>

          {/* Where the money goes: straight to the seller's Stripe account. */}
          <MoneyFlow fees={[PLANS.BASIC.feePercent, PLANS.PRO.feePercent, PLANS.NETWORK.feePercent]} />

          {/* More ways to earn. */}
          <section id="earn" className="lp-section scroll-mt-16">
            <div className="mx-auto max-w-6xl px-5 sm:px-6">
              <SectionHeading align="left" eyebrow={t("More ways to earn")} title={t("Not just one checkout.")} />
              <div className="mt-14">
                <EarnExplorer />
              </div>
            </div>
            <MethodsBand />
          </section>

          {/* Onboarding. */}
          <section id="start" className="lp-section scroll-mt-16">
            <div className="mx-auto max-w-6xl px-5 sm:px-6">
              <SectionHeading eyebrow={t("Getting started")} title={t("From zero to your first sale")} />
              <FirstSale />
            </div>
          </section>

          {/* Developers. */}
          <section id="developers" className="lp-section scroll-mt-16 border-t border-white/[0.06]">
            <div className="lp-noise" aria-hidden="true" />
            <div className="relative mx-auto max-w-6xl px-5 sm:px-6">
              <SectionHeading align="left" eyebrow={t("For developers")} title={t("One tag. One webhook.")} lead={t("Add a checkout button. Receive verified payment events. Fulfil orders on your backend.")} />
              <div className="mt-14">
                <DevShowcase />
              </div>
            </div>
          </section>

          {/* quickshop, built on quickpay. */}
          <section className="lp-section relative overflow-hidden border-t border-white/[0.06]">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-[38rem] bg-[radial-gradient(55%_60%_at_50%_0%,rgb(45_212_167/0.11),transparent_70%)]" aria-hidden="true" />
            <div className="relative mx-auto max-w-6xl px-5 sm:px-6">
              <QuickshopShowcase />
            </div>
          </section>

          {/* Pricing. */}
          <section id="pricing" className="lp-section scroll-mt-16 border-t border-white/[0.06]">
            <div className="lp-glow left-1/2 top-40 h-96 w-[44rem] -translate-x-1/2 bg-[#8b3dff]/15" aria-hidden="true" />
            <div className="relative mx-auto max-w-6xl px-5 sm:px-6">
              <SectionHeading
                eyebrow={t("nav::Pricing")}
                title={t("Pay only when you sell")}
                lead={t("Start free. Paid plans lower the platform fee and reach further back in your sales charts. One plan covers quickpay and quickshop.")}
              />
              <PricingPlans cards={planCards(PLANS, t)} />
            </div>
          </section>

          {/* The last checkout on the page. */}
          <FinalCta feePercent={PLANS.BASIC.feePercent} />
        </main>

        <footer className="relative border-t border-white/[0.08]">
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-5 py-12 sm:px-6 md:flex-row md:items-start md:justify-between">
            <div className="max-w-xs">
              <Link href="/" className="flex w-fit items-center gap-2.5 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[#b66dff]/60">
                <Image src="/logo.webp" width={24} height={24} alt={t("quickpay logo")} />
                <span className="font-mono text-xs font-bold tracking-[0.2em] text-white">
                  quick<span className="text-[#b66dff]">pay</span>
                </span>
              </Link>
              <p className="mt-4 text-sm leading-relaxed text-white/40">{t("Payments for Discord servers and websites, paid straight to your own Stripe account.")}</p>
            </div>
            <div className="flex flex-col gap-6 md:items-end">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                <Link href="/docs" className={footerLinkClass}>
                  {t("Docs")}
                </Link>
                <Link href={`/terms?lang=${legalLang}`} className={footerLinkClass}>
                  {t("Terms")}
                </Link>
                <Link href={`/privacy?lang=${legalLang}`} className={footerLinkClass}>
                  {t("Privacy")}
                </Link>
                <Link href={`/seller-terms?lang=${legalLang}`} className={footerLinkClass}>
                  {t("Seller terms")}
                </Link>
                <Link href={`/cookies?lang=${legalLang}`} className={footerLinkClass}>
                  {t("Cookies")}
                </Link>
                <Link href={`/dpa?lang=${legalLang}`} className={footerLinkClass}>
                  {t("Data processing")}
                </Link>
                <Link href={SUPPORT_URL} target="_blank" className={footerLinkClass}>
                  {t("Support")}
                </Link>
                <a href={STATUS_URL} target="_blank" rel="noopener noreferrer" className={footerLinkClass}>
                  {t("Status")}
                </a>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <LanguageSwitch value={lang} langs={SITE_LANGS} label={t("Language")} />
                <p className="text-sm font-medium text-white/40">
                  Copyright &copy; 2024-{new Date().getFullYear()}{" "}
                  <Link href="https://kotelek.dev" target="_blank" className="rounded font-bold text-[#c99bff] outline-none transition-colors duration-200 hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]/60">
                    xKotelek
                  </Link>
                </p>
              </div>
            </div>
          </div>
        </footer>
      </div>
    </Provider>
  );
}
