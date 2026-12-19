import Image from "next/image";
import Link from "next/link";

import HeaderAuth from "@/components/HeaderAuth";
import GetStartedButton from "@/components/GetStartedButton";
import Spotlight from "@/components/Spotlight";
import Reveal from "@/components/Reveal";
import { CURRENCIES } from "@/lib/currencies";
import PricingPlans from "@/components/PricingPlans";
import StatsStrip from "@/components/StatsStrip";
import { facts } from "@/content/stats";
import { usageStats } from "@/lib/usage-stats";
import LanguageSwitch from "@/components/i18n/LanguageSwitch";
import { I18nProvider } from "@/components/i18n/I18nProvider";
import PolishProvider from "@/components/i18n/PolishProvider";
import { planCatalog } from "@/lib/plans";
import { planCards } from "@/lib/plan-view";
import { msg } from "@/lib/i18n";
import { getLang, getT } from "@/lib/i18n-server";
import { buttonClass, surfaceClass } from "@/components/ui/styles";

const SUPPORT_URL = "https://discord.gg/HJJtYx3jJT";

const PLANS = planCatalog();

const navLinkClass =
  "rounded-lg px-4 py-2 text-sm font-semibold text-white/60 outline-none transition-colors duration-200 hover:bg-white/5 hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]/60";

const footerLinkClass =
  "rounded text-sm font-medium text-white/40 outline-none transition-colors duration-200 hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]/60";

const CAPABILITIES = [
  {
    label: "01",
    title: msg("Direct charges"),
    text: msg("Every payment is created on the seller's own Stripe account. They pay Stripe's fee, they own their money, and quickpay never holds a balance."),
  },
  {
    label: "02",
    title: msg("Automatic delivery"),
    text: msg("A Discord sale grants the role and DMs the buyer the moment payment clears. A website sale fires a signed webhook at your own backend."),
  },
  {
    label: "03",
    title: msg("Discount codes"),
    text: msg("Percentage codes for /buy in Discord, percentage or fixed amount codes for your website and product pages, all with usage limits. The last use is claimed atomically, so two buyers can never spend the same one."),
  },
  {
    label: "04",
    title: msg("Free to start"),
    text: msg("No monthly fee and no setup cost. quickpay takes a share of each sale, so it only earns when you do."),
  },
];

const MORE_WAYS = [
  {
    label: msg("PRODUCT PAGES"),
    title: msg("No website needed"),
    text: msg("Publish a product on its own quickpay page and share the link or QR code in a bio, a stream or a chat."),
  },
  {
    label: msg("ROLE SUBSCRIPTIONS"),
    title: msg("Monthly or yearly Discord roles"),
    text: msg("Members subscribe to a role, billed by Stripe on your account. The role follows the subscription, and members manage it in the Stripe customer portal."),
  },
  {
    label: msg("AFFILIATES"),
    title: msg("Partners who bring buyers"),
    text: msg("Give partners a referral link or code and a commission. quickpay tracks what they earn after refunds, and you pay them yourself."),
  },
  {
    label: msg("TIPS"),
    title: msg("Pay what you want"),
    text: msg("Tip jars and pay what you want products with a minimum, a maximum and suggested amounts. Supporters can add their name and a message."),
  },
  {
    label: msg("GOALS"),
    title: msg("Fundraising goals on stream"),
    text: msg("Set a target, pick the products that count towards it, and show the progress bar and tip alerts in OBS as browser sources."),
  },
  {
    label: msg("LOCAL PAYMENTS"),
    title: msg("BLIK, Przelewy24 and wallets"),
    text: msg("Buyers pay by card, BLIK, Przelewy24, Apple Pay or Google Pay, whichever methods you turn on in your Stripe account."),
  },
];

const FLOW = [
  { step: msg("Checkout"), detail: msg("A member runs /buy, or a visitor clicks your button, and pays through Stripe.") },
  { step: msg("Webhook"), detail: msg("quickpay records the sale the moment Stripe confirms payment - not when the tab closes.") },
  { step: msg("Delivery"), detail: msg("The bot grants the role and DMs the buyer, or your server gets a signed event.") },
  { step: msg("Payout"), detail: msg("Stripe settles to the seller's own bank on its normal schedule.") },
];

const PLATFORM_FEATURES = [
  { title: msg("Signed webhooks"), text: msg("HMAC-SHA256 on every event, with a test sender built into the dashboard.") },
  { title: msg("Refunds"), text: msg("Refund a sale from the dashboard. The role is taken back once Stripe confirms the refund.") },
  { title: msg("Sale notifications"), text: msg("Post sales, refunds, disputes and failed payments to a Discord channel.") },
  { title: msg("Unique codes"), text: msg("Upload license keys or gift codes. Each buyer gets one, and no code is sent twice.") },
  { title: msg("Sales export"), text: msg("Download every sale as CSV, and your whole account as JSON, whenever you want.") },
  { title: msg("Multi-currency"), text: msg("Charge in {count} currencies, each settled by Stripe in its own.") },
];

const EMBED_SNIPPET = [
  { text: "<quickpay-checkout-button", cls: "text-[#b66dff]" },
  { text: '  website-id="web_18170..."', cls: "text-white/70" },
  { text: '  checkout-button-id="btn_35e92..."', cls: "text-white/70" },
  { text: "></quickpay-checkout-button>", cls: "text-[#b66dff]" },
  { text: '<script src="/quickpay.v1.js">', cls: "text-white/40" },
];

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
  const fees = {
    free: t.percent(PLANS.BASIC.feePercent),
    pro: t.percent(PLANS.PRO.feePercent),
    network: t.percent(PLANS.NETWORK.feePercent),
  };

  return (
    <Provider>
      <div className="relative min-h-screen overflow-x-clip">
        <div className="grid-fade" />

        <header className="sticky top-0 z-50 border-b border-white/10 bg-black/80 backdrop-blur-md">
          <div className="mx-auto flex w-full max-w-5xl items-center justify-between px-6 py-5">
            <Link href="/" className="flex items-center gap-3 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[#b66dff]/60">
              <Image src="/logo.webp" width={32} height={32} alt={t("quickpay logo")} priority />
              <span className="font-mono text-sm font-bold tracking-[0.2em] text-white">
                quick<span className="text-[#b66dff]">pay</span>
              </span>
            </Link>

            <div className="flex items-center gap-2">
              <Link
                href={SUPPORT_URL}
                target="_blank"
                className={`hidden sm:block ${navLinkClass}`}
              >
                {t("Support")}
              </Link>
              <Link href="/docs" className={navLinkClass}>
                {t("Docs")}
              </Link>
              <HeaderAuth />
            </div>
          </div>
        </header>

        <main className="relative z-10 mx-auto w-full max-w-5xl px-6">
          <section className="flex flex-col items-center py-24 text-center md:py-32">
            <Reveal>
              <p className="font-mono text-xs tracking-[0.3em] text-[#b66dff]">{t("PAYMENTS INFRASTRUCTURE")}</p>
            </Reveal>
            <Reveal delay={80}>
              <h1 className="mt-5 max-w-2xl text-4xl font-black leading-[1.08] text-white md:text-6xl">
                {t("The payment layer for your {place}", { place: <span className="text-[#b66dff]">{t("hero::Discord server")}</span> })}
              </h1>
            </Reveal>
            <Reveal delay={160}>
              <p className="mt-5 max-w-xl text-lg font-medium text-white/50">
                {t("quickpay handles checkout and payouts for Discord shops and website checkout buttons. Sellers connect their own Stripe account, so the money never passes through us.")}
              </p>
            </Reveal>
            <Reveal delay={240}>
              <div className="mt-10 flex flex-col gap-3 sm:flex-row">
                <GetStartedButton />
                <Link href="#how" className={buttonClass("secondary", "lg")}>
                  {t("How it works")}
                </Link>
              </div>
            </Reveal>
            <Reveal delay={320}>
              <p className="mt-8 font-mono text-xs tracking-[0.2em] text-white/25">
                {t("POWERED BY STRIPE CONNECT · NO BALANCE HELD")}
              </p>
            </Reveal>
          </section>

          <Reveal>
            <StatsStrip facts={facts} usage={usage} />
          </Reveal>

          <section id="sell" className="scroll-mt-24 py-16">
            <Reveal className="text-center">
              <p className="font-mono text-xs tracking-[0.3em] text-[#b66dff]">{t("TWO SURFACES")}</p>
              <h2 className="mt-4 text-3xl font-black text-white md:text-4xl">{t("Sell where your buyers already are")}</h2>
              <p className="mx-auto mt-4 max-w-xl text-base font-medium text-white/50">
                {t("One account, one Stripe connection, two ways to take money. Use either, or both.")}
              </p>
            </Reveal>

            <div className="mt-12 grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Reveal from="left">
                <Spotlight className={`lift flex h-full flex-col rounded-2xl border border-white/10 ${surfaceClass} p-8 hover:border-[#b66dff]/40`}>
                  <p className="font-mono text-xs tracking-[0.3em] text-[#b66dff]">{t("IN DISCORD")}</p>
                  <h3 className="mt-4 text-xl font-bold text-white">{t("A shop inside your server")}</h3>
                  <p className="mt-3 text-base font-medium text-white/50">
                    {t("Members run {command}, pick a product and pay. The bot grants the role and DMs the delivery message itself.", {
                      command: <code className="font-mono text-sm text-[#b66dff]">/buy</code>,
                    })}
                  </p>

                  {/* Mirrors the Components V2 message the bot actually sends. */}
                  <div className="v2-card mt-7 p-4" aria-hidden>
                    <p className="text-sm font-bold text-white">{t("Shop")}</p>
                    <div className="v2-rule my-3" />
                    <p className="font-mono text-xs text-white/60">
                      <span className="font-bold text-white">{t("VIP rank")}</span> · 9.99 USD
                    </p>
                    <p className="mt-1 font-mono text-xs text-white/60">
                      <span className="font-bold text-white">{t("Server booster kit")}</span> · 4.99 USD
                    </p>
                    <div className="v2-rule my-3" />
                    <div className="flex items-center justify-between rounded-lg bg-[#1e1f22] px-3 py-2 text-xs text-white/40">
                      {t("Select a product")}
                      <span className="text-white/30">▾</span>
                    </div>
                  </div>
                </Spotlight>
              </Reveal>

              <Reveal from="right" delay={90}>
                <Spotlight className={`lift flex h-full flex-col rounded-2xl border border-white/10 ${surfaceClass} p-8 hover:border-[#b66dff]/40`}>
                  <p className="font-mono text-xs tracking-[0.3em] text-[#b66dff]">{t("ON YOUR SITE")}</p>
                  <h3 className="mt-4 text-xl font-bold text-white">{t("One tag, embedded checkout")}</h3>
                  <p className="mt-3 text-base font-medium text-white/50">
                    {t("Drop the element anywhere in your HTML. Stripe checkout opens in a modal, and a signed webhook tells your backend to unlock the purchase.")}
                  </p>

                  <div className="mt-7 overflow-x-auto rounded-xl border border-white/10 bg-black/50 p-4">
                    <pre className="font-mono text-xs leading-relaxed">
                      {EMBED_SNIPPET.map((line, index) => (
                        <div key={line.text} className={line.cls}>
                          {line.text}
                          {index === EMBED_SNIPPET.length - 1 ? <span className="caret" /> : null}
                        </div>
                      ))}
                    </pre>
                  </div>
                </Spotlight>
              </Reveal>
            </div>
          </section>

          <section className="py-16">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {CAPABILITIES.map((item, index) => (
                <Reveal key={item.label} from={index % 2 === 0 ? "left" : "right"} delay={(index % 2) * 90}>
                  <Spotlight className={`lift h-full rounded-2xl border border-white/10 ${surfaceClass} p-8 hover:border-[#b66dff]/40`}>
                    <p className="font-mono text-xs tracking-[0.3em] text-[#b66dff]">{item.label}</p>
                    <h2 className="mt-5 text-lg font-bold text-white">{t(item.title)}</h2>
                    <p className="mt-3 text-base font-medium text-white/50">{t(item.text)}</p>
                  </Spotlight>
                </Reveal>
              ))}
            </div>
          </section>

          <section id="more" className="scroll-mt-24 py-16">
            <Reveal className="text-center">
              <p className="font-mono text-xs tracking-[0.3em] text-[#b66dff]">{t("MORE WAYS TO GET PAID")}</p>
              <h2 className="mt-4 text-3xl font-black text-white md:text-4xl">{t("Made for creators and communities")}</h2>
              <p className="mx-auto mt-4 max-w-xl text-base font-medium text-white/50">
                {t("Sell without a website, reward the people who send you buyers, and let fans support you live.")}
              </p>
            </Reveal>

            <div className="mt-12 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {MORE_WAYS.map((item, index) => (
                <Reveal key={item.label} delay={(index % 3) * 90}>
                  <Spotlight className={`lift h-full rounded-2xl border border-white/10 ${surfaceClass} p-8 hover:border-[#b66dff]/40`}>
                    <p className="font-mono text-xs tracking-[0.3em] text-[#b66dff]">{t(item.label)}</p>
                    <h3 className="mt-5 text-lg font-bold text-white">{t(item.title)}</h3>
                    <p className="mt-3 text-base font-medium text-white/50">{t(item.text)}</p>
                  </Spotlight>
                </Reveal>
              ))}
            </div>
          </section>

          <section id="how" className="scroll-mt-24 py-16">
            <Reveal className="text-center">
              <p className="font-mono text-xs tracking-[0.3em] text-[#b66dff]">{t("HOW IT WORKS")}</p>
              <h2 className="mt-4 text-3xl font-black text-white md:text-4xl">{t("The life of a sale")}</h2>
            </Reveal>

            <Reveal from="scale" delay={100}>
              <div className="mt-8 h-px w-full flow-line" />
            </Reveal>

            <div className="mt-12 grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
              {FLOW.map((item, index) => (
                <Reveal key={item.step} delay={index * 120}>
                  <div className={`h-full rounded-2xl border border-white/10 ${surfaceClass} p-5 transition-colors duration-300 hover:border-[#b66dff]/40`}>
                    <p className="font-mono text-xs text-[#b66dff]">{String(index + 1).padStart(2, "0")}</p>
                    <h3 className="mt-2 font-bold text-white">{t(item.step)}</h3>
                    <p className="mt-2 text-sm font-medium text-white/50">{t(item.detail)}</p>
                  </div>
                </Reveal>
              ))}
            </div>
          </section>

          <section className="py-16">
            <Reveal className="text-center">
              <p className="font-mono text-xs tracking-[0.3em] text-[#b66dff]">{t("SETTLED IN")}</p>
            </Reveal>
            <Reveal from="scale" delay={80}>
              <div className="ticker mt-6">
                {/* Duplicated once so the -50% translate lands on an identical frame. */}
                <div className="ticker-track">
                  {[0, 1].map((half) => (
                    <div key={half} className="flex shrink-0 items-center gap-3 pr-3" aria-hidden={half === 1}>
                      {CURRENCIES.map((currency) => (
                        <span
                          key={currency.code}
                          className={`whitespace-nowrap rounded-full border border-white/10 ${surfaceClass} px-4 py-2 font-mono text-xs font-bold tracking-widest text-white/45`}
                        >
                          {currency.code}
                        </span>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            </Reveal>
          </section>

          <section id="pricing" className="scroll-mt-24 py-16">
            <Reveal className="text-center">
              <p className="font-mono text-xs tracking-[0.3em] text-[#b66dff]">{t("PRICING")}</p>
              <h2 className="mt-4 text-3xl font-black text-white md:text-4xl">{t("Pay only when you sell")}</h2>
              <p className="mx-auto mt-4 max-w-xl text-base font-medium text-white/50">
                {PLANS.NETWORK.feePercent === 0
                  ? t("No subscription needed to take payments. Free takes {free} of each sale, Pro lowers the platform fee to {pro} and Network removes it. One plan covers quickpay and quickshop.", fees)
                  : t("No subscription needed to take payments. Free takes {free} of each sale, Pro lowers the platform fee to {pro} and Network to {network}. One plan covers quickpay and quickshop.", fees)}
              </p>
            </Reveal>

            <PricingPlans cards={planCards(PLANS, t)} />
          </section>

          <section className="py-16">
            <Reveal className="text-center">
              <p className="font-mono text-xs tracking-[0.3em] text-[#b66dff]">{t("EVERYTHING ELSE")}</p>
              <h2 className="mt-4 text-3xl font-black text-white md:text-4xl">{t("Built in, not bolted on")}</h2>
            </Reveal>

            <div className="mt-12 grid grid-cols-1 gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 sm:grid-cols-2 lg:grid-cols-3">
              {PLATFORM_FEATURES.map((item, index) => (
                <Reveal key={item.title} delay={(index % 3) * 80} className="h-full">
                  <div className={`h-full ${surfaceClass} p-6`}>
                    <h3 className="text-base font-bold text-white">{t(item.title)}</h3>
                    <p className="mt-2 text-sm font-medium text-white/50">{t(item.text, { count: CURRENCIES.length })}</p>
                  </div>
                </Reveal>
              ))}
            </div>
          </section>

          <section className="py-16">
            <Reveal from="scale">
              <div className={`flex flex-wrap items-center justify-between gap-6 rounded-2xl border border-white/10 ${surfaceClass} p-8 md:p-10`}>
                <div>
                  <h2 className="text-xl font-bold text-white">{t("Selling on Minecraft?")}</h2>
                  <p className="mt-2 max-w-md text-base font-medium text-white/50">
                    {t("quickshop is the ready-made storefront built on this API. Create a shop, add items, share the link.")}
                  </p>
                  <p className="mt-3 max-w-md text-xs font-medium text-white/30">
                    {t("Not an official Minecraft product. Not approved by or associated with Mojang or Microsoft.")}
                  </p>
                </div>
                <Link href="https://quickshop.kotelek.dev" className={buttonClass("secondary")}>
                  {t("Visit quickshop")}
                </Link>
              </div>
            </Reveal>
          </section>

          <section className="pb-24 pt-8">
            <Reveal from="scale">
              <div className={`overflow-hidden rounded-2xl border border-[#b66dff]/25 ${surfaceClass} p-10 text-center md:p-14`}>
                <div className="relative">
                  <h2 className="text-3xl font-black text-white md:text-4xl">{t("Start taking payments today")}</h2>
                  <p className="mx-auto mt-4 max-w-md text-base font-medium text-white/50">
                    {t("Sign in with Discord, connect Stripe, and your first product can be live in a few minutes.")}
                  </p>
                  <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
                    <GetStartedButton />
                    <Link href={SUPPORT_URL} target="_blank" className={buttonClass("secondary", "lg")}>
                      {t("Join the Discord")}
                    </Link>
                  </div>
                </div>
              </div>
            </Reveal>
          </section>
        </main>

        <footer className="relative z-10 border-t border-white/10">
          <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 px-6 py-8 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-4">
              <p className="font-mono text-xs tracking-[0.2em] text-white/30">QUICKPAY</p>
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
        </footer>
      </div>
    </Provider>
  );
}
