import Image from "next/image";
import Link from "next/link";

import HeaderAuth from "@/components/HeaderAuth";
import GetStartedButton from "@/components/GetStartedButton";
import Spotlight from "@/components/Spotlight";
import CountUp from "@/components/CountUp";
import Reveal from "@/components/Reveal";
import { CURRENCIES } from "@/lib/currencies";
import { FREE_FEE_PERCENT, PRO_FEE_PERCENT, PRO_PRICE_MONTHLY } from "@/lib/fees";
import { legalPublished } from "@/lib/legal-flag";

const SUPPORT_URL = "https://discord.gg/HJJtYx3jJT";

const CAPABILITIES = [
  {
    label: "01",
    title: "Direct charges",
    text: "Every payment is created on the seller's own Stripe account. They pay Stripe's fee, they own their money, and quickpay never holds a balance.",
  },
  {
    label: "02",
    title: "Automatic delivery",
    text: "A Discord sale grants the role and DMs the buyer the moment payment clears. A website sale fires a signed webhook at your own backend.",
  },
  {
    label: "03",
    title: "Discount codes",
    text: "Percentage codes with usage limits, redeemed at checkout. The last use is claimed atomically, so two buyers can never spend the same one.",
  },
  {
    label: "04",
    title: "Free to start",
    text: "No monthly fee and no setup cost. quickpay takes a share of each sale, so it only earns when you do.",
  },
];

const FLOW = [
  { step: "Checkout", detail: "A member runs /buy, or a visitor clicks your button, and pays through Stripe." },
  { step: "Webhook", detail: "quickpay records the sale the moment Stripe confirms payment - not when the tab closes." },
  { step: "Delivery", detail: "The bot grants the role and DMs the buyer, or your server gets a signed event." },
  { step: "Payout", detail: "Stripe settles to the seller's own bank on its normal schedule." },
];

const PLATFORM_FEATURES = [
  { title: "Signed webhooks", text: "HMAC-SHA256 on every event, with a test sender built into the dashboard." },
  { title: "Refunds in one click", text: "Refund a sale from the dashboard; the buyer's record updates instantly." },
  { title: "Sale notifications", text: "Post checkouts, sales, failures and refunds into any Discord channel." },
  { title: "Product categories", text: "Group what you sell so a long shop stays readable to buyers." },
  { title: "Sales export", text: "Download every sale as CSV, and your whole account as JSON, whenever you want." },
  { title: "Multi-currency", text: `Charge in ${CURRENCIES.length} currencies, each settled by Stripe in its own.` },
];

const EMBED_SNIPPET = [
  { text: "<quickpay-checkout-button", cls: "text-[#b66dff]" },
  { text: '  website-id="web_18170…"', cls: "text-white/70" },
  { text: '  checkout-button-id="btn_35e92…"', cls: "text-white/70" },
  { text: "></quickpay-checkout-button>", cls: "text-[#b66dff]" },
  { text: '<script src="/quickpay.v1.js">', cls: "text-white/40" },
];

export default function Home() {
  return (
    <div className="relative min-h-screen overflow-x-clip">
      <div className="aurora" />
      <div className="grid-fade" />

      {/* Sticks to the top so the nav stays reachable down the long marketing
          page. The bar spans the viewport while the row inside keeps the same
          max-width as the content, so the backdrop covers the full edge. */}
      <header className="sticky top-0 z-50 border-b border-white/10 bg-[#090013]/85 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between px-6 py-5">
          <Link href="/" className="flex items-center gap-3">
            <Image src="/logo.webp" width={32} height={32} alt="quickpay logo" priority />
            <span className="font-mono text-sm font-bold tracking-[0.2em] text-white">
              quick<span className="text-[#b66dff]">pay</span>
            </span>
          </Link>

          <div className="flex items-center gap-2">
            <Link
              href={SUPPORT_URL}
              target="_blank"
              className="hidden rounded-lg px-4 py-2 text-sm font-semibold text-white/60 transition-colors duration-200 hover:bg-white/5 hover:text-white sm:block"
            >
              Support
            </Link>
            <Link
              href="/docs"
              className="rounded-lg px-4 py-2 text-sm font-semibold text-white/60 transition-colors duration-200 hover:bg-white/5 hover:text-white"
            >
              Docs
            </Link>
            <HeaderAuth />
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto w-full max-w-5xl px-6">
        <section className="flex flex-col items-center py-24 text-center md:py-32">
          <Reveal>
            <p className="font-mono text-xs tracking-[0.3em] text-[#b66dff]">PAYMENTS INFRASTRUCTURE</p>
          </Reveal>
          <Reveal delay={80}>
            <h1 className="mt-5 max-w-2xl text-4xl font-black leading-[1.08] text-white md:text-6xl">
              The payment layer for your <span className="gradient-text">Discord server</span>
            </h1>
          </Reveal>
          <Reveal delay={160}>
            <p className="mt-5 max-w-xl text-lg font-medium text-white/50">
              quickpay handles checkout and payouts for Discord shops and website checkout buttons. Sellers connect
              their own Stripe account, so the money never passes through us.
            </p>
          </Reveal>
          <Reveal delay={240}>
            <div className="mt-10 flex flex-col gap-3 sm:flex-row">
              <GetStartedButton />
              <Link
                href="#how"
                className="rounded-xl border border-white/10 bg-[#0d0a12] px-6 py-3 text-sm font-semibold text-white/80 transition-colors duration-200 hover:border-[#b66dff]/40 hover:text-white"
              >
                How it works
              </Link>
            </div>
          </Reveal>
          <Reveal delay={320}>
            <p className="mt-8 font-mono text-xs tracking-[0.2em] text-white/25">
              POWERED BY STRIPE CONNECT · NO BALANCE HELD
            </p>
          </Reveal>
        </section>

        <section id="sell" className="scroll-mt-24 py-16">
          <Reveal className="text-center">
            <p className="font-mono text-xs tracking-[0.3em] text-[#b66dff]">TWO SURFACES</p>
            <h2 className="mt-4 text-3xl font-black text-white md:text-4xl">Sell where your buyers already are</h2>
            <p className="mx-auto mt-4 max-w-xl text-base font-medium text-white/50">
              One account, one Stripe connection, two ways to take money. Use either, or both.
            </p>
          </Reveal>

          <div className="mt-12 grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Reveal from="left">
              <Spotlight className="lift flex h-full flex-col rounded-2xl border border-white/10 bg-[#0d0a12] p-8 hover:border-[#b66dff]/40">
                <p className="font-mono text-xs tracking-[0.3em] text-[#b66dff]">IN DISCORD</p>
                <h3 className="mt-4 text-xl font-bold text-white">A shop inside your server</h3>
                <p className="mt-3 text-base font-medium text-white/50">
                  Members run <code className="font-mono text-sm text-[#b66dff]">/buy</code>, pick a product and pay.
                  The bot grants the role and DMs the delivery message itself.
                </p>

                {/* Mirrors the Components V2 message the bot actually sends. */}
                <div className="v2-card mt-7 p-4" aria-hidden>
                  <p className="text-sm font-bold text-white">Shop</p>
                  <div className="v2-rule my-3" />
                  <p className="font-mono text-xs text-white/60">
                    <span className="font-bold text-white">VIP rank</span> · 9.99 USD
                  </p>
                  <p className="mt-1 font-mono text-xs text-white/60">
                    <span className="font-bold text-white">Server booster kit</span> · 4.99 USD
                  </p>
                  <div className="v2-rule my-3" />
                  <div className="flex items-center justify-between rounded-lg bg-[#1e1f22] px-3 py-2 text-xs text-white/40">
                    Select a product
                    <span className="text-white/30">▾</span>
                  </div>
                </div>
              </Spotlight>
            </Reveal>

            <Reveal from="right" delay={90}>
              <Spotlight className="lift flex h-full flex-col rounded-2xl border border-white/10 bg-[#0d0a12] p-8 hover:border-[#b66dff]/40">
                <p className="font-mono text-xs tracking-[0.3em] text-[#b66dff]">ON YOUR SITE</p>
                <h3 className="mt-4 text-xl font-bold text-white">One tag, embedded checkout</h3>
                <p className="mt-3 text-base font-medium text-white/50">
                  Drop the element anywhere in your HTML. Stripe checkout opens in a modal, and a signed webhook tells
                  your backend to unlock the purchase.
                </p>

                <div className="mt-7 overflow-x-auto rounded-lg border border-white/10 bg-[#08060c] p-4">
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
                <Spotlight className="lift h-full rounded-2xl border border-white/10 bg-[#0d0a12] p-8 hover:border-[#b66dff]/40">
                  <p className="font-mono text-xs tracking-[0.3em] text-[#b66dff]">{item.label}</p>
                  <h2 className="mt-5 text-lg font-bold text-white">{item.title}</h2>
                  <p className="mt-3 text-base font-medium text-white/50">{item.text}</p>
                </Spotlight>
              </Reveal>
            ))}
          </div>
        </section>

        <section id="how" className="scroll-mt-24 py-16">
          <Reveal className="text-center">
            <p className="font-mono text-xs tracking-[0.3em] text-[#b66dff]">HOW IT WORKS</p>
            <h2 className="mt-4 text-3xl font-black text-white md:text-4xl">The life of a sale</h2>
          </Reveal>

          <Reveal from="scale" delay={100}>
            <div className="mt-8 h-px w-full flow-line" />
          </Reveal>

          <div className="mt-12 grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {FLOW.map((item, index) => (
              <Reveal key={item.step} delay={index * 120}>
                <div className="h-full rounded-xl border border-white/10 bg-[#0d0a12]/60 p-5 transition-colors duration-300 hover:border-[#b66dff]/40">
                  <p className="font-mono text-xs text-[#b66dff]">{String(index + 1).padStart(2, "0")}</p>
                  <h3 className="mt-2 font-bold text-white">{item.step}</h3>
                  <p className="mt-2 text-sm font-medium text-white/50">{item.detail}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </section>

        <section className="py-16">
          <Reveal className="text-center">
            <p className="font-mono text-xs tracking-[0.3em] text-[#b66dff]">SETTLED IN</p>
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
                        className="whitespace-nowrap rounded-full border border-white/10 bg-[#0d0a12] px-4 py-2 font-mono text-xs font-bold tracking-widest text-white/45"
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

        <section id="pricing" className="halo scroll-mt-24 py-16">
          <Reveal className="text-center">
            <p className="font-mono text-xs tracking-[0.3em] text-[#b66dff]">PRICING</p>
            <h2 className="mt-4 text-3xl font-black text-white md:text-4xl">Pay only when you sell</h2>
            <p className="mx-auto mt-4 max-w-xl text-base font-medium text-white/50">
              No subscription needed to take payments. Basic takes a small share of each sale; Pro lowers the
              platform fee to {PRO_FEE_PERCENT}% on every sale, in quickpay and quickshop alike.
            </p>
          </Reveal>

          <div className="mt-12 grid grid-cols-1 gap-4 md:grid-cols-2">
            <Reveal from="left">
              <Spotlight className="lift h-full rounded-2xl border border-white/10 bg-[#0d0a12] p-8">
                <h3 className="text-lg font-bold text-white">Basic</h3>
                <div className="mt-6 flex items-baseline gap-2">
                  <span className="text-4xl font-black text-white">
                    <CountUp value={FREE_FEE_PERCENT} decimals={0} suffix="%" />
                  </span>
                  <span className="text-sm font-medium text-white/40">per sale</span>
                </div>
                <p className="mt-3 text-sm font-medium text-white/50">
                  Unlimited servers and websites. Money settles to your own Stripe account.
                </p>
              </Spotlight>
            </Reveal>

            <Reveal from="right" delay={90}>
              <Spotlight className="lift h-full rounded-2xl border border-[#b66dff]/40 bg-[#0d0a12] p-8">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-bold text-white">Pro</h3>
                  <span className="rounded-full border border-[#b66dff]/40 px-3 py-1 text-xs font-bold text-[#b66dff]">
                    ${PRO_PRICE_MONTHLY}/mo
                  </span>
                </div>
                <div className="mt-6 flex items-baseline gap-2">
                  <span className="text-4xl font-black text-white">
                    <CountUp value={PRO_FEE_PERCENT} decimals={0} suffix="%" />
                  </span>
                  <span className="text-sm font-medium text-white/40">per sale</span>
                </div>
                <p className="mt-3 text-sm font-medium text-white/50">
                  No platform fee on any server or website. The same plan covers your quickshop stores.
                </p>
              </Spotlight>
            </Reveal>
          </div>
        </section>

        <section className="py-16">
          <Reveal className="text-center">
            <p className="font-mono text-xs tracking-[0.3em] text-[#b66dff]">EVERYTHING ELSE</p>
            <h2 className="mt-4 text-3xl font-black text-white md:text-4xl">Built in, not bolted on</h2>
          </Reveal>

          <div className="mt-12 grid grid-cols-1 gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 sm:grid-cols-2 lg:grid-cols-3">
            {PLATFORM_FEATURES.map((item, index) => (
              <Reveal key={item.title} delay={(index % 3) * 80} className="h-full">
                <div className="h-full bg-[#0d0a12] p-6 transition-colors duration-300 hover:bg-[#120e19]">
                  <h3 className="text-base font-bold text-white">{item.title}</h3>
                  <p className="mt-2 text-sm font-medium text-white/50">{item.text}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </section>

        <section className="py-16">
          <Reveal from="scale">
            <div className="flex flex-wrap items-center justify-between gap-6 rounded-2xl border border-white/10 bg-[#0d0a12] p-8 md:p-10">
              <div>
                <h2 className="text-xl font-bold text-white">Selling on Minecraft?</h2>
                <p className="mt-2 max-w-md text-base font-medium text-white/50">
                  quickshop is the ready-made storefront built on this API. Create a shop, add items, share the link.
                </p>
              </div>
              <Link
                href="https://quickshop.kotelek.dev"
                className="shine rounded-xl border border-white/10 bg-white/5 px-5 py-2.5 text-sm font-bold text-white/80 transition-colors duration-200 hover:border-[#b66dff]/40 hover:text-white"
              >
                Visit quickshop
              </Link>
            </div>
          </Reveal>
        </section>

        <section className="pb-24 pt-8">
          <Reveal from="scale">
            <div className="halo overflow-hidden rounded-2xl border border-[#b66dff]/25 bg-[#0d0a12] p-10 text-center md:p-14">
              <div className="relative">
                <h2 className="text-3xl font-black text-white md:text-4xl">Start taking payments today</h2>
                <p className="mx-auto mt-4 max-w-md text-base font-medium text-white/50">
                  Sign in with Discord, connect Stripe, and your first product can be live in a few minutes.
                </p>
                <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
                  <GetStartedButton />
                  <Link
                    href={SUPPORT_URL}
                    target="_blank"
                    className="rounded-xl border border-white/10 bg-white/5 px-6 py-3 text-sm font-semibold text-white/80 transition-colors duration-200 hover:border-[#b66dff]/40 hover:text-white"
                  >
                    Join the Discord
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
            <Link href="/docs" className="text-sm font-medium text-white/40 transition-colors duration-200 hover:text-white">
              Docs
            </Link>
            <Link href="/terms" className="text-sm font-medium text-white/40 transition-colors duration-200 hover:text-white">
              Terms
            </Link>
            <Link href="/privacy" className="text-sm font-medium text-white/40 transition-colors duration-200 hover:text-white">
              Privacy
            </Link>
            {legalPublished() && (
              <>
                <Link href="/seller-terms" className="text-sm font-medium text-white/40 transition-colors duration-200 hover:text-white">
                  Seller terms
                </Link>
                <Link href="/cookies" className="text-sm font-medium text-white/40 transition-colors duration-200 hover:text-white">
                  Cookies
                </Link>
                <Link href="/dpa" className="text-sm font-medium text-white/40 transition-colors duration-200 hover:text-white">
                  Data processing
                </Link>
              </>
            )}
            <Link
              href={SUPPORT_URL}
              target="_blank"
              className="text-sm font-medium text-white/40 transition-colors duration-200 hover:text-white"
            >
              Support
            </Link>
          </div>
          <p className="text-sm font-medium text-white/40">
            Copyright &copy; 2024-{new Date().getFullYear()}{" "}
            <Link href="https://kotelek.dev" target="_blank" className="font-bold text-[#b66dff] hover:text-white">
              xKotelek
            </Link>
          </p>
        </div>
      </footer>
    </div>
  );
}
