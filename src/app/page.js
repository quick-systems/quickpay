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
import Faq, { faqJsonLd } from "@/components/home/Faq";
import SiteFooter from "@/components/home/SiteFooter";
import JsonLd from "@/components/seo/JsonLd";
import { SolutionsColumn } from "@/components/seo/MarketingPage";
import { FinalCta, SectionHeading, UseCases } from "@/components/home/Sections";
import { HowItWorks, PaymentFlow } from "@/components/home/Story";
import { ChannelIcon } from "@/components/home/ui";
import DashProvider from "@/components/i18n/DashProvider";
import SiteProvider from "@/components/i18n/SiteProvider";
import { planCatalog } from "@/lib/plans";
import { organizationJsonLd, softwareApplicationJsonLd, websiteJsonLd } from "@/lib/seo";
import { planCards } from "@/lib/plan-view";
import { getLang, getT } from "@/lib/i18n-server";
import { msg } from "@/lib/i18n";
import { normaliseSiteLang, SITE_LANGS } from "@/lib/site-lang";
import { htmlLang } from "@/lib/locales";

const PLANS = planCatalog();

// Who the hero speaks to, in the pill above the headline.
const HERO_AUDIENCES = [
  { kind: "discord", label: msg("Discord servers"), tone: "text-[#a5adff]" },
  { kind: "page", label: msg("Creators"), tone: "text-[#f0abfc]" },
  { kind: "website", label: msg("Websites"), tone: "text-[#d9c2ff]" },
];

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
  const [lang, t] = await Promise.all([getLang(), getT()]);
  // Polish keeps the site's words with the dashboard's; the other languages have them apart.
  const Provider = lang === "en" || lang === "pl" ? DashProvider : SiteProvider;

  return (
    <Provider key={lang} lang={lang}>
      {/* What the page is, for search engines: the site, its publisher, the product and the questions below. */}
      <JsonLd data={[websiteJsonLd(), organizationJsonLd(), softwareApplicationJsonLd(), faqJsonLd(t, PLANS)]} />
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
              {/* Who it is for, before what it does. */}
              <p className="lp-fade-up mb-6 inline-flex max-w-full flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-[1.1rem] border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-[13px] font-medium leading-snug text-white/75 backdrop-blur-sm sm:mb-7 sm:rounded-full" style={{ "--i": 0 }}>
                {HERO_AUDIENCES.map((audience, index) => (
                  <span key={audience.kind} className="inline-flex items-center gap-x-3">
                    {index > 0 && <span className="h-3.5 w-px bg-white/15" aria-hidden="true" />}
                    <span className="inline-flex items-center gap-1.5">
                      <ChannelIcon kind={audience.kind} className={`h-4 w-4 ${audience.tone}`} />
                      {t(audience.label)}
                    </span>
                  </span>
                ))}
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
                {t("Sell roles, subscriptions and digital products in Discord, on your website or on a product page. Buyers pay into your own Stripe account, and orders deliver automatically.")}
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

          {/* One showcase, three places to buy: each tab runs a whole sale in the browser, nothing is charged. */}
          <section id="product" data-band className="lp-section lp-band scroll-mt-16">
            <div className="lp-glow lp-drift left-[12%] top-[18%] h-96 w-[34rem] bg-[#5865f2]/15" aria-hidden="true" />
            <div className="lp-glow lp-drift-rev right-[10%] top-[30%] h-96 w-[34rem] bg-[#b66dff]/15" aria-hidden="true" />
            <div className="relative mx-auto max-w-6xl px-5 sm:px-6">
              <SectionHeading
                eyebrow={t("See it in action")}
                title={t("Checkout, right where they are.")}
                lead={t("Three real flows: Discord, a website and a product page. Click through them, nothing is charged.")}
              />
              <div className="mt-12">
                <ProductShowcase />
              </div>
            </div>
          </section>

          {/* Who sells with quickpay, each with a page of its own. */}
          <UseCases />

          {/* Setup: two shared steps, then a path per product. */}
          <HowItWorks />

          {/* One payment, step by step, and where the money goes: straight to the seller's Stripe account. */}
          <PaymentFlow fees={[PLANS.BASIC.feePercent, PLANS.PRO.feePercent, PLANS.NETWORK.feePercent]} />

          {/* More ways to earn: every extra in one explorer instead of a section each. */}
          <section id="earn" data-band className="lp-section lp-band scroll-mt-16">
            <div className="mx-auto max-w-6xl px-5 sm:px-6">
              <SectionHeading align="left" eyebrow={t("More ways to earn")} title={t("Not just one checkout.")} />
              <div className="mt-14">
                <EarnExplorer />
              </div>
            </div>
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
                lead={t("Start free with one server or website. Paid plans lower the platform fee and add room to grow, a team and tools for affiliates, promotions and developers.")}
              />
              <PricingPlans cards={planCards(PLANS, t)} />
            </div>
          </section>

          {/* Questions people ask before they connect Stripe, right after the prices. */}
          <section id="faq" data-band className="lp-section lp-band scroll-mt-16">
            <div className="relative mx-auto max-w-6xl px-5 sm:px-6">
              <SectionHeading eyebrow={t("FAQ")} title={t("Questions before you start")} />
              <div className="mx-auto mt-12 max-w-3xl">
                <Faq />
              </div>
            </div>
          </section>

          {/* The last checkout on the page. */}
          <FinalCta feePercent={PLANS.BASIC.feePercent} />
        </main>

        <SiteFooter lang={lang} extra={<SolutionsColumn />} />
      </div>
    </Provider>
  );
}
