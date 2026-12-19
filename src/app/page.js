import Image from "next/image";
import Link from "next/link";

import GetStartedButton from "@/components/GetStartedButton";
import PricingPlans from "@/components/PricingPlans";
import StatsStrip from "@/components/StatsStrip";
import SiteNav from "@/components/home/SiteNav";
import HeroVisual from "@/components/home/HeroVisual";
import DiscordDemo from "@/components/home/DiscordDemo";
import WebsiteDemo from "@/components/home/WebsiteDemo";
import SaleJourney from "@/components/home/SaleJourney";
import EarnExplorer from "@/components/home/EarnExplorer";
import DevShowcase from "@/components/home/DevShowcase";
import { BuiltIn, FinalCta, FirstSale, MoneyFlow, QuickshopBand, SectionHeading } from "@/components/home/Sections";
import { ArrowIcon, CheckIcon } from "@/components/home/ui";
import { facts } from "@/content/stats";
import { usageStats } from "@/lib/usage-stats";
import LanguageSwitch from "@/components/i18n/LanguageSwitch";
import { I18nProvider } from "@/components/i18n/I18nProvider";
import PolishProvider from "@/components/i18n/PolishProvider";
import { planCatalog } from "@/lib/plans";
import { planCards } from "@/lib/plan-view";
import { msg } from "@/lib/i18n";
import { getLang, getT } from "@/lib/i18n-server";

const SUPPORT_URL = "https://discord.gg/HJJtYx3jJT";

const PLANS = planCatalog();

const footerLinkClass =
  "rounded text-sm font-medium text-white/40 outline-none transition-colors duration-200 hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]/60";

const DISCORD_POINTS = [
  msg("Roles for a set time or for good"),
  msg("Unique codes, stock and buyer limits"),
  msg("Receipts, and invoices when you turn them on"),
  msg("Speaks your server's language"),
];

const WEBSITE_POINTS = [
  msg("Works on any site, including WordPress, Wix and Webflow"),
  msg("Discount and referral codes at checkout"),
  msg("A popup designed to match your brand"),
  msg("A signed webhook tells your backend to deliver"),
];

function Points({ items, t }) {
  return (
    <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
      {items.map((item) => (
        <li key={item} className="flex gap-3 text-[15px] text-white/70">
          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#b66dff]/15 text-[#d9c2ff]">
            <CheckIcon className="h-3 w-3" />
          </span>
          {t(item)}
        </li>
      ))}
    </ul>
  );
}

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
          {/* Hero */}
          <section className="relative overflow-hidden pb-20 pt-28 sm:pt-36 lg:pb-28">
            <div className="lp-hero-light" aria-hidden="true" />
            <div className="grid-fade" aria-hidden="true" />
            <div className="lp-horizon" aria-hidden="true" />

            <div className="lp-parallax-fade relative mx-auto flex max-w-6xl flex-col items-center px-5 text-center sm:px-6">
              <Link
                href="#features"
                className="qp-rise group inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] py-1 pl-1 pr-3 text-[12px] font-medium text-white/65 outline-none backdrop-blur transition-colors hover:border-[#b66dff]/40 hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]/60"
              >
                <span className="rounded-full bg-[#b66dff]/20 px-2 py-0.5 text-[11px] text-[#e3cfff]">{t("One account")}</span>
                <span className="hidden sm:inline">{t("Discord, websites, product pages and subscriptions")}</span>
                <ArrowIcon className="h-3 w-3" />
              </Link>

              <h1 className="lp-h1 qp-rise mt-7 max-w-5xl" style={{ "--i": 1 }}>
                <span className="lp-ink block">{t("Sell everywhere.")}</span>
                <span className="lp-ink-violet block pb-2">{t("Get paid directly.")}</span>
              </h1>

              <p className="lp-lead qp-rise mt-6 max-w-2xl" style={{ "--i": 2 }}>
                {t("Discord shops, website checkout buttons and product pages, all paid straight into your own Stripe account. Roles, codes and webhooks go out on their own.")}
              </p>

              <div className="qp-rise mt-9 flex w-full flex-col items-center justify-center gap-3 sm:w-auto sm:flex-row" style={{ "--i": 3 }}>
                <GetStartedButton className="w-full sm:w-auto" />
                <Link href="#features" className="lp-btn lp-btn-ghost lp-btn-lg w-full sm:w-auto">
                  {t("Explore quickpay")}
                </Link>
              </div>

              <p className="qp-rise mt-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[12px] text-white/40" style={{ "--i": 4 }}>
                <span>{t("Sign in with Discord")}</span>
                <span className="h-1 w-1 rounded-full bg-white/20" aria-hidden="true" />
                <span>{t("No monthly fee to start")}</span>
                <span className="h-1 w-1 rounded-full bg-white/20" aria-hidden="true" />
                <span>{t("Built on Stripe Connect")}</span>
              </p>
            </div>

            <div className="qp-rise relative mt-14 px-5 sm:mt-16 sm:px-6" style={{ "--i": 5 }}>
              <HeroVisual />
            </div>
          </section>

          <div className="mx-auto max-w-6xl px-5 sm:px-6">
            <StatsStrip facts={facts} usage={usage} />
          </div>

          {/* Selling channels */}
          <section id="features" className="lp-section scroll-mt-16">
            <div className="lp-glow left-[-10%] top-40 h-96 w-96 bg-[#5865f2]/20" aria-hidden="true" />
            <div className="relative mx-auto max-w-6xl px-5 sm:px-6">
              <SectionHeading
                eyebrow={t("Two ways to sell")}
                title={t("Sell where your buyers already are")}
                lead={t("One account, one Stripe connection, two ways to take money. Use either, or both.")}
              />

              <div className="mt-20 grid items-center gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
                <div>
                  <p className="font-mono text-xs tracking-[0.2em] text-[#c9cdfb]">{t("IN DISCORD")}</p>
                  <h3 className="lp-h3 mt-4 text-white">{t("A shop inside your server")}</h3>
                  <p className="mt-4 text-base leading-relaxed text-white/55">
                    {t("Members run {command}, pick a product and pay. The bot grants the role and DMs the delivery message itself.", {
                      command: <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-sm text-[#d9c2ff]">/buy</code>,
                    })}
                  </p>
                  <Points items={DISCORD_POINTS} t={t} />
                </div>
                <DiscordDemo />
              </div>

              <div className="mt-28 grid items-center gap-10 lg:grid-cols-[1.2fr_0.8fr] lg:gap-16">
                <div className="lg:order-2">
                  <p className="font-mono text-xs tracking-[0.2em] text-[#d9c2ff]">{t("ON YOUR SITE")}</p>
                  <h3 className="lp-h3 mt-4 text-white">{t("One tag, embedded checkout")}</h3>
                  <p className="mt-4 text-base leading-relaxed text-white/55">
                    {t("Drop the element anywhere in your HTML. Stripe checkout opens in a modal, and a signed webhook tells your backend to unlock the purchase.")}
                  </p>
                  <Points items={WEBSITE_POINTS} t={t} />
                </div>
                <div className="lg:order-1">
                  <WebsiteDemo />
                </div>
              </div>

              <div className="mt-20 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <GetStartedButton />
                <Link href="#how" className="lp-btn lp-btn-ghost lp-btn-lg">
                  {t("See how a sale works")}
                </Link>
              </div>
            </div>
          </section>

          {/* The life of a sale, told by scrolling */}
          <section id="how" className="lp-section scroll-mt-16 border-t border-white/[0.06]">
            <div className="lp-glow right-[-5%] top-1/3 h-[30rem] w-[30rem] bg-[#8b3dff]/15" aria-hidden="true" />
            <div className="relative mx-auto max-w-6xl px-5 sm:px-6">
              <SectionHeading eyebrow={t("How it works")} title={t("The life of a sale")} lead={t("One payment, from the first click to your bank. Scroll to follow it.")} />
              <SaleJourney />
            </div>
          </section>

          {/* More ways to earn */}
          <section id="more" className="lp-section scroll-mt-16">
            <div className="relative mx-auto max-w-6xl px-5 sm:px-6">
              <SectionHeading
                eyebrow={t("More ways to earn")}
                title={t("One platform, more ways to get paid")}
                lead={t("Sell without a website, bill monthly, reward partners and let fans support you live.")}
              />
              <div className="mt-16">
                <EarnExplorer />
              </div>
            </div>
          </section>

          {/* Direct charges */}
          <section id="payouts" className="lp-section scroll-mt-16 border-t border-white/[0.06]">
            <div className="lp-glow left-1/2 top-24 h-80 w-[40rem] -translate-x-1/2 bg-[#6d6cff]/15" aria-hidden="true" />
            <div className="relative mx-auto max-w-6xl px-5 sm:px-6">
              <SectionHeading
                eyebrow={t("Your money")}
                title={t("Payments that belong to you")}
                lead={t("Every payment is created on your own Stripe account. quickpay never holds your money, so there is nothing to withdraw and nothing to wait for.")}
              />
              <MoneyFlow />
            </div>
          </section>

          {/* Onboarding */}
          <section id="start" className="lp-section scroll-mt-16">
            <div className="relative mx-auto max-w-6xl px-5 sm:px-6">
              <SectionHeading eyebrow={t("Getting started")} title={t("From zero to your first sale")} lead={t("Your first product can be live in a few minutes.")} />
              <FirstSale />
            </div>
          </section>

          {/* Developers */}
          <section id="developers" className="lp-section scroll-mt-16 border-t border-white/[0.06]">
            <div className="lp-noise" aria-hidden="true" />
            <div className="relative mx-auto max-w-6xl px-5 sm:px-6">
              <div className="flex flex-col justify-between gap-8 lg:flex-row lg:items-end">
                <SectionHeading
                  align="left"
                  eyebrow={t("For developers")}
                  title={t("Fits the stack you already have")}
                  lead={t("One custom element for checkout and signed webhooks for fulfilment. No SDK to install, no payment code to maintain.")}
                />
                <Link href="/docs#payment-webhooks" className="lp-btn lp-btn-ghost lp-btn-md shrink-0 self-start lg:self-auto">
                  {t("Read the webhook docs")} <ArrowIcon />
                </Link>
              </div>
              <div className="mt-14">
                <DevShowcase />
                <BuiltIn />
              </div>
            </div>
          </section>

          {/* Pricing */}
          <section id="pricing" className="lp-section scroll-mt-16">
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

          {/* quickshop */}
          <section className="relative pb-[clamp(5rem,11vw,9rem)]">
            <div className="mx-auto max-w-6xl px-5 sm:px-6">
              <QuickshopBand />
            </div>
          </section>

          {/* Final call to action */}
          <section className="relative pb-24">
            <div className="mx-auto max-w-6xl px-5 sm:px-6">
              <FinalCta />
            </div>
          </section>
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
