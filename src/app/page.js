import Image from "next/image";
import Link from "next/link";

import GetStartedButton from "@/components/GetStartedButton";
import PricingPlans from "@/components/PricingPlans";
import StatsStrip from "@/components/StatsStrip";
import SiteNav from "@/components/home/SiteNav";
import HeroStage from "@/components/home/HeroStage";
import ProductShowcase from "@/components/home/ProductShowcase";
import EarnExplorer from "@/components/home/EarnExplorer";
import DevShowcase from "@/components/home/DevShowcase";
import QuickshopShowcase from "@/components/home/QuickshopShowcase";
import Motion from "@/components/home/Motion";
import { FinalCta, MethodsBand, SectionHeading } from "@/components/home/Sections";
import { HowItWorks, PaymentFlow } from "@/components/home/Story";
import { ChannelIcon } from "@/components/home/ui";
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
  "rounded text-sm font-medium text-white/50 outline-none transition-colors duration-200 hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]/60";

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
        <Motion />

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
              {/* Both products, before what they share. */}
              <p className="lp-fade-up mb-6 inline-flex max-w-full flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-[1.1rem] border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-[13px] font-medium leading-snug text-white/75 backdrop-blur-sm sm:mb-7 sm:rounded-full" style={{ "--i": 0 }}>
                <span className="inline-flex items-center gap-1.5">
                  <ChannelIcon kind="discord" className="h-4 w-4 text-[#a5adff]" />
                  {t("Discord bot")}
                </span>
                <span className="h-3.5 w-px bg-white/15" aria-hidden="true" />
                <span className="inline-flex items-center gap-1.5">
                  <ChannelIcon kind="website" className="h-4 w-4 text-[#d9c2ff]" />
                  {t("Website checkout")}
                </span>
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

          {/* The two products side by side, then each one hands on. */}
          <section id="product" data-band className="lp-section lp-band scroll-mt-16">
            <div className="lp-glow lp-drift left-[12%] top-[18%] h-96 w-[34rem] bg-[#5865f2]/15" aria-hidden="true" />
            <div className="lp-glow lp-drift-rev right-[10%] top-[30%] h-96 w-[34rem] bg-[#b66dff]/15" aria-hidden="true" />
            <div className="relative mx-auto max-w-6xl px-5 sm:px-6">
              <SectionHeading eyebrow={t("Two ways to sell")} title={t("Checkout, right where they are.")} />
              <div className="mt-14">
                <ProductShowcase />
              </div>
            </div>
          </section>

          {/* Setup: two shared steps, then a path per product. */}
          <HowItWorks />

          {/* One payment, step by step, and where the money goes: straight to the seller's Stripe account. */}
          <PaymentFlow fees={[PLANS.BASIC.feePercent, PLANS.PRO.feePercent, PLANS.NETWORK.feePercent]} />

          {/* More ways to earn. */}
          <section id="earn" data-band className="lp-section lp-band scroll-mt-16">
            <div className="mx-auto max-w-6xl px-5 sm:px-6">
              <SectionHeading align="left" eyebrow={t("More ways to earn")} title={t("Not just one checkout.")} />
              <div className="mt-14">
                <EarnExplorer />
              </div>
            </div>
            <MethodsBand />
          </section>

          {/* Developers. */}
          <section id="developers" data-band className="lp-section lp-band scroll-mt-16">
            <div className="lp-noise" aria-hidden="true" />
            <div className="relative mx-auto max-w-6xl px-5 sm:px-6">
              <SectionHeading align="left" eyebrow={t("For developers")} title={t("One tag. One webhook.")} lead={t("Add a checkout button. Receive verified payment events. Fulfil orders on your backend.")} />
              <div className="mt-14">
                <DevShowcase />
              </div>
            </div>
          </section>

          {/* quickshop, built on quickpay. */}
          <section data-band className="lp-section lp-band relative overflow-hidden">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-[38rem] bg-[radial-gradient(55%_60%_at_50%_0%,rgb(45_212_167/0.11),transparent_70%)]" aria-hidden="true" />
            <div className="relative mx-auto max-w-6xl px-5 sm:px-6">
              <QuickshopShowcase />
            </div>
          </section>

          {/* Pricing. */}
          <section id="pricing" data-band className="lp-section lp-band scroll-mt-16">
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
          <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#b66dff]/50 to-transparent" aria-hidden="true" />
          <div className="mx-auto grid w-full max-w-6xl gap-10 px-5 pb-10 pt-14 sm:px-6 md:grid-cols-[1.2fr_2fr] md:gap-12">
            <div className="max-w-xs">
              <Link href="/" className="flex w-fit items-center gap-2.5 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[#b66dff]/60">
                <Image src="/logo.webp" width={24} height={24} alt={t("quickpay logo")} />
                <span className="font-mono text-xs font-bold tracking-[0.2em] text-white">
                  quick<span className="text-[#b66dff]">pay</span>
                </span>
              </Link>
              <p className="mt-4 text-sm leading-relaxed text-white/50">{t("Payments for Discord servers and websites, paid straight to your own Stripe account.")}</p>
            </div>
            <nav aria-label={t("Footer")} className="grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-3">
              <div>
                <p className="text-[13px] font-semibold text-white/85">{t("Product")}</p>
                <ul className="mt-4 flex flex-col gap-3">
                  <li>
                    <Link href="#product" className={footerLinkClass}>
                      {t("Features")}
                    </Link>
                  </li>
                  <li>
                    <Link href="#journey" className={footerLinkClass}>
                      {t("How it works")}
                    </Link>
                  </li>
                  <li>
                    <Link href="#pricing" className={footerLinkClass}>
                      {t("nav::Pricing")}
                    </Link>
                  </li>
                </ul>
              </div>
              <div>
                <p className="text-[13px] font-semibold text-white/85">{t("Resources")}</p>
                <ul className="mt-4 flex flex-col gap-3">
                  <li>
                    <Link href="/docs" className={footerLinkClass}>
                      {t("Docs")}
                    </Link>
                  </li>
                  <li>
                    <a href={SUPPORT_URL} target="_blank" rel="noopener noreferrer" className={footerLinkClass}>
                      {t("Support")}
                    </a>
                  </li>
                  <li>
                    <a href={STATUS_URL} target="_blank" rel="noopener noreferrer" className={footerLinkClass}>
                      {t("Status")}
                    </a>
                  </li>
                </ul>
              </div>
              <div>
                <p className="text-[13px] font-semibold text-white/85">{t("Legal")}</p>
                <ul className="mt-4 flex flex-col gap-3">
                  <li>
                    <Link href={`/terms?lang=${legalLang}`} className={footerLinkClass}>
                      {t("Terms")}
                    </Link>
                  </li>
                  <li>
                    <Link href={`/privacy?lang=${legalLang}`} className={footerLinkClass}>
                      {t("Privacy")}
                    </Link>
                  </li>
                  <li>
                    <Link href={`/seller-terms?lang=${legalLang}`} className={footerLinkClass}>
                      {t("Seller terms")}
                    </Link>
                  </li>
                  <li>
                    <Link href={`/cookies?lang=${legalLang}`} className={footerLinkClass}>
                      {t("Cookies")}
                    </Link>
                  </li>
                  <li>
                    <Link href={`/dpa?lang=${legalLang}`} className={footerLinkClass}>
                      {t("Data processing")}
                    </Link>
                  </li>
                </ul>
              </div>
            </nav>
          </div>
          <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 border-t border-white/[0.06] px-5 py-6 sm:px-6">
            <LanguageSwitch value={lang} langs={SITE_LANGS} label={t("Language")} />
            <p className="text-sm font-medium text-white/50">
              Copyright &copy; 2024-{new Date().getFullYear()}{" "}
              <Link href="https://kotelek.dev" target="_blank" className="rounded font-bold text-[#c99bff] outline-none transition-colors duration-200 hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]/60">
                xKotelek
              </Link>
            </p>
          </div>
        </footer>
      </div>
    </Provider>
  );
}
