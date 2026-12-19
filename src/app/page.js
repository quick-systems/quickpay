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
import { FinalCta, FirstSale, MethodsBand, MoneyFlow, SectionHeading } from "@/components/home/Sections";
import { facts } from "@/content/stats";
import { usageStats } from "@/lib/usage-stats";
import LanguageSwitch from "@/components/i18n/LanguageSwitch";
import { I18nProvider } from "@/components/i18n/I18nProvider";
import PolishProvider from "@/components/i18n/PolishProvider";
import { planCatalog } from "@/lib/plans";
import { planCards } from "@/lib/plan-view";
import { getLang, getT } from "@/lib/i18n-server";

const SUPPORT_URL = "https://discord.gg/HJJtYx3jJT";

const PLANS = planCatalog();

const footerLinkClass =
  "rounded text-sm font-medium text-white/40 outline-none transition-colors duration-200 hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]/60";

export async function generateMetadata() {
  const t = await getT();
  if (t.lang !== "pl") return {};
  return {
    title: { absolute: t("quickpay - payments for Discord servers and websites") },
    description: t("quickpay is the payment layer for Discord servers and websites. Sellers connect their own Stripe account, take payments through website checkout buttons or the Discord bot, and get paid out automatically. Free to start, a small fee per sale."),
  };
}

export default async function Home() {
  const [lang, t, usage] = await Promise.all([getLang(), getT(), usageStats()]);
  const Provider = lang === "pl" ? PolishProvider : I18nProvider;

  return (
    <Provider>
      <div className="lp relative min-h-screen overflow-x-clip bg-black">
        <SiteNav />

        <main>
          {/* Hero: two lines, one action, and the product doing the talking. */}
          <section className="relative overflow-hidden pb-10 pt-28 sm:pt-32 lg:pb-14">
            <div className="lp-aurora" aria-hidden="true">
              <span className="left-[18%] top-[-12%] h-[30rem] w-[40rem] bg-[#8b3dff]/45" />
              <span className="right-[6%] top-[22%] h-[24rem] w-[26rem] bg-[#6d6cff]/25" />
              <span className="left-[2%] top-[40%] h-[20rem] w-[24rem] bg-[#e879f9]/15" />
            </div>
            <div className="lp-grid" aria-hidden="true" />
            <div className="lp-horizon top-[58%]" aria-hidden="true" />

            <div className="lp-hero-out relative mx-auto flex max-w-6xl flex-col items-center px-5 text-center sm:px-6">
              <h1 className="lp-h1">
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
              <p className="lp-lead lp-fade-up mt-6 max-w-xl" style={{ "--i": 2 }}>
                {t("Discord, websites and product pages. Paid straight into your own Stripe account.")}
              </p>
              <div className="lp-fade-up mt-8 flex w-full flex-col items-center justify-center gap-3 sm:w-auto sm:flex-row" style={{ "--i": 3 }}>
                <GetStartedButton className="w-full sm:w-auto" />
                <Link href="#product" className="lp-btn lp-btn-ghost lp-btn-lg w-full sm:w-auto">
                  {t("Explore quickpay")}
                </Link>
              </div>
            </div>

            <div className="lp-stage-in relative mt-10 px-5 sm:mt-12 sm:px-6">
              <div className="lp-tilt">
                <HeroStage />
              </div>
            </div>
          </section>

          <div className="mx-auto max-w-6xl px-5 sm:px-6">
            <StatsStrip facts={facts} usage={usage} />
          </div>

          {/* The product, hands on. */}
          <section id="product" className="lp-section scroll-mt-16">
            <SectionHeading eyebrow={t("Try it")} title={t("Checkout, right where they are.")} lead={t("Two real flows. Click through them, nothing is charged.")} className="px-5 sm:px-6" />
            <div className="mx-auto mt-14 max-w-6xl px-5 sm:px-6">
              <ProductShowcase />
            </div>
          </section>

          {/* The life of a sale, told by scrolling. */}
          <section id="journey" className="relative scroll-mt-16 border-t border-white/[0.06] pt-[clamp(6rem,13vw,10.5rem)] pb-[clamp(4rem,8vw,6rem)] lg:pb-0">
            <SectionHeading eyebrow={t("How it works")} title={t("The life of a sale")} lead={t("One payment, from the first click to your bank. Scroll to follow it.")} className="px-5 sm:px-6" />
            <div className="mt-16 lg:mt-0">
              <Journey />
            </div>
          </section>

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

          {/* Direct charges, on a light sheet. */}
          <MoneyFlow />

          {/* Onboarding. */}
          <section id="start" className="lp-section scroll-mt-16">
            <div className="mx-auto max-w-6xl px-5 sm:px-6">
              <SectionHeading eyebrow={t("Getting started")} title={t("From zero to your first sale")} lead={t("Your first product can be live in a few minutes.")} />
              <FirstSale />
            </div>
          </section>

          {/* Developers. */}
          <section id="developers" className="lp-section scroll-mt-16 border-t border-white/[0.06]">
            <div className="lp-noise" aria-hidden="true" />
            <div className="relative mx-auto max-w-6xl px-5 sm:px-6">
              <SectionHeading align="left" eyebrow={t("For developers")} title={t("One tag. One webhook.")} lead={t("No SDK to install, no payment code to maintain.")} />
              <div className="mt-14">
                <DevShowcase />
              </div>
            </div>
          </section>

          {/* Pricing. */}
          <section id="pricing" className="lp-section scroll-mt-16 border-t border-white/[0.06]">
            <div className="lp-glow left-1/2 top-40 h-96 w-[44rem] -translate-x-1/2 bg-[#8b3dff]/15" aria-hidden="true" />
            <div className="relative mx-auto max-w-6xl px-5 sm:px-6">
              <SectionHeading
                eyebrow={t("nav::Pricing")}
                title={t("Pay only when you sell")}
                lead={t("Start free with no monthly fee. Paid plans lower the platform fee. One plan covers quickpay and quickshop.")}
              />
              <PricingPlans cards={planCards(PLANS, t)} />
            </div>
          </section>

          {/* quickshop. */}
          <section className="lp-section overflow-hidden border-t border-white/[0.06]">
            <div className="mx-auto max-w-6xl px-5 sm:px-6">
              <QuickshopShowcase />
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
                <Link href="/terms" className={footerLinkClass}>
                  {t("Terms")}
                </Link>
                <Link href="/privacy" className={footerLinkClass}>
                  {t("Privacy")}
                </Link>
                <Link href="/seller-terms" className={footerLinkClass}>
                  {t("Seller terms")}
                </Link>
                <Link href="/cookies" className={footerLinkClass}>
                  {t("Cookies")}
                </Link>
                <Link href="/dpa" className={footerLinkClass}>
                  {t("Data processing")}
                </Link>
                <Link href={SUPPORT_URL} target="_blank" className={footerLinkClass}>
                  {t("Support")}
                </Link>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <LanguageSwitch value={lang} label={t("Language")} />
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
