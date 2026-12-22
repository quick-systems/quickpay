"use client";

import { useState } from "react";

import { useT } from "@/components/i18n/I18nProvider";
import { useReducedMotion } from "@/lib/browser-state";
import { msg } from "@/lib/i18n";
import { useInView, useTicker } from "@/components/home/hooks";
import { BotAvatar, BrowserChrome, ChannelIcon, CheckIcon, LockIcon, MockField, PopupShell, Spinner, StatusPill } from "@/components/home/ui";

// One sale per channel. Ticks: 0 idle, 1 buyer presses buy, 2 checkout opens, 3 processing, 4 paid,
// 5 money lands, 6 delivered, 7 and 8 hold, then the next channel.
const TICK = 850;
const TICKS = 9;
const FINAL = 6;

const CHANNELS = [
  { id: "discord", label: msg("Discord"), shop: "Blockhaven", product: msg("VIP rank"), amount: 9.99, currency: "USD" },
  { id: "website", label: msg("Website"), shop: "Pixelforge", product: msg("Pro license"), amount: 24, currency: "EUR" },
  { id: "page", label: msg("Product page"), shop: "Kasia Draws", product: msg("Sticker pack"), amount: 49, currency: "PLN" },
];

function PressButton({ pressed, className, children }) {
  return (
    <span data-press={pressed} className={`lp-press inline-flex items-center justify-center gap-1.5 transition-transform duration-300 ${pressed ? "scale-95" : ""} ${className}`}>
      {children}
    </span>
  );
}

function DiscordSource({ phase, t }) {
  const delivered = phase >= FINAL;
  return (
    <div className="lp-discord flex h-full text-left">
      <div className="hidden w-[60px] shrink-0 flex-col items-center gap-2 bg-[var(--dc-rail)] py-3 sm:flex" aria-hidden="true">
        <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#5865f2] text-xs font-bold text-white">BH</span>
        <span className="h-0.5 w-7 rounded bg-white/10" />
        <span className="h-10 w-10 rounded-full bg-[#2b2d31]" />
        <span className="h-10 w-10 rounded-full bg-[#2b2d31]" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <p className="flex items-center gap-2 border-b border-black/25 px-4 py-2.5 text-[13px] font-semibold text-white sm:py-3 sm:text-sm">
          <span className="text-lg leading-none text-[#80848e]">#</span> shop
        </p>
        <div className="flex-1 space-y-3 overflow-hidden px-4 py-3 sm:py-4">
          <p className="flex items-center gap-1.5 pl-11 text-[11px] text-[#949ba4] sm:text-[12px]">
            <span className="font-semibold text-[#dbdee1]">mira</span> {t("used")} <span className="rounded bg-[#5865f2]/30 px-1 text-[#c9cdfb]">/buy</span>
          </p>
          <div className="flex gap-3">
            <BotAvatar className="h-8 w-8" />
            <div className="min-w-0 flex-1">
              <p className="text-[12px] font-semibold text-white sm:text-[13px]">quickpay</p>
              <div className="lp-dc-card mt-1 max-w-[300px] p-3">
                <p className="text-[13px] font-semibold text-white sm:text-[14px]">{t("Almost there")}</p>
                <p className="mt-0.5 text-[12px] text-[#dbdee1] sm:text-[13px]">
                  <span className="font-semibold">{t("VIP rank")}</span> · {t.money(9.99, "USD")}
                </p>
                <PressButton pressed={phase === 1} className="mt-2.5 rounded-[4px] bg-[#5865f2] px-3.5 py-1.5 text-[12px] font-medium text-white">
                  <LockIcon className="h-3 w-3" /> {t("Pay now")}
                </PressButton>
              </div>
              <p className="mt-1 text-[10px] text-[#949ba4] sm:text-[11px]">{t("Only you can see this")}</p>
            </div>
          </div>
          {delivered && (
            <div className="lp-pop-in flex gap-3">
              <BotAvatar className="h-8 w-8" />
              <div className="lp-dc-card min-w-0 max-w-[300px] flex-1 p-3" style={{ borderLeftColor: "#23a55a" }}>
                <p className="flex items-center gap-1.5 text-[13px] font-semibold text-white">
                  <CheckIcon className="h-3.5 w-3.5 text-[#23a55a]" /> {t("Payment complete")}
                </p>
                <p className="mt-0.5 text-[12px] text-[#dbdee1]">
                  {t("Thanks for your support. {product} is now yours.", { product: <strong key="p">{t("VIP rank")}</strong> })}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function WebsiteSource({ phase, t }) {
  return (
    <BrowserChrome url="pixelforge.dev/pricing" tone="light" className="h-full !rounded-[inherit] border-0">
      <div className="flex h-full flex-col bg-[#f6f5f9] text-[#16121d]">
        <div className="flex items-center justify-between border-b border-black/[0.06] bg-white px-4 py-2.5 sm:px-5">
          <span className="text-[13px] font-bold tracking-tight">Pixelforge</span>
          <span className="hidden gap-4 text-[11px] text-black/45 sm:flex" aria-hidden="true">
            <span>{t("Features")}</span>
            <span>{t("nav::Pricing")}</span>
          </span>
        </div>
        <div className="grid flex-1 items-center gap-4 p-4 sm:grid-cols-[1fr_1fr] sm:p-6">
          <div className="hidden sm:block">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#7c3aed]">{t("nav::Pricing")}</p>
            <p className="mt-1.5 text-xl font-bold leading-tight tracking-tight">{t("Ship pixel-perfect sprites, faster.")}</p>
            <p className="mt-1.5 text-[12px] text-black/50">{t("One payment, lifetime updates.")}</p>
          </div>
          <div className="rounded-2xl border border-black/[0.07] bg-white p-4 shadow-[0_12px_40px_-20px_rgba(20,10,40,0.35)]">
            <p className="text-[13px] font-semibold">{t("Pro license")}</p>
            <p className="mt-0.5 text-2xl font-bold tracking-tight">{t.money(24, "EUR")}</p>
            <PressButton pressed={phase === 1} className="mt-3 w-full rounded-xl bg-[#611aa8] px-3 py-2 text-[12px] font-semibold text-white">
              {t("Buy {name} - {price}", { name: t("Pro license"), price: t.money(24, "EUR") })}
            </PressButton>
          </div>
        </div>
      </div>
    </BrowserChrome>
  );
}

function PageSource({ phase, t }) {
  const paid = phase >= FINAL;
  return (
    <BrowserChrome url="quickpay.kotelek.dev/p/sticker-pack" className="h-full !rounded-[inherit] border-0">
      <div className="flex h-full flex-col bg-[#0d0a12] text-white">
        <div className="flex items-center gap-2.5 px-4 pt-3 sm:px-5 sm:pt-4">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#17121f] text-[12px] font-bold text-[#b66dff]">K</span>
          <span className="text-[13px] font-semibold">Kasia Draws</span>
        </div>
        <div className="grid flex-1 grid-cols-[0.9fr_1fr] items-center gap-4 p-4 sm:gap-5 sm:p-5">
          <div className="relative flex aspect-square items-center justify-center overflow-hidden rounded-2xl border border-[#2a2233]" aria-hidden="true">
            <div className="absolute inset-0" style={{ background: "radial-gradient(120% 90% at 20% 10%, rgb(182 109 255 / 0.55), transparent 60%), radial-gradient(90% 80% at 90% 90%, rgb(232 121 249 / 0.35), transparent 60%), #17121f" }} />
            <span className="relative text-5xl font-bold sm:text-6xl">S</span>
          </div>
          <div className="min-w-0">
            {paid && (
              <p className="lp-pop-in mb-2 flex items-center gap-1.5 rounded-lg border border-[#2dd4a7]/40 bg-[#2dd4a7]/10 px-2.5 py-1.5 text-[11px] font-semibold text-[#5ef0c6]">
                <CheckIcon className="h-3.5 w-3.5" /> {t("Payment received")}
              </p>
            )}
            <p className="text-lg font-bold leading-tight sm:text-xl">{t("Sticker pack")}</p>
            <p className="mt-1 text-base font-semibold tabular-nums sm:text-lg">{t.money(49, "PLN")}</p>
            <PressButton pressed={phase === 1} className="mt-3 w-full rounded-xl bg-[#611aa8] px-3 py-2 text-[12px] font-semibold text-white">
              {t("Buy now")}
            </PressButton>
            <p className="mt-2 flex items-center gap-1 text-[10px] text-[#a59bb3]">
              <LockIcon className="h-3 w-3" /> {t("Secure checkout by Stripe")}
            </p>
          </div>
        </div>
      </div>
    </BrowserChrome>
  );
}

function Checkout({ channel, phase, t }) {
  const price = t.money(channel.amount, channel.currency);
  return (
    <PopupShell shop={channel.shop}>
      <div className="space-y-2.5 p-4">
        <div className="flex items-baseline justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold leading-snug">{t(channel.product)}</p>
            <p className="text-[11px] text-[#a59bb3]">{t("Order summary")}</p>
          </div>
          <p className="text-lg font-semibold tabular-nums">{price}</p>
        </div>
        <MockField>buyer@example.com</MockField>
        <MockField className="flex items-center justify-between">
          <span>4242 4242 4242 4242</span>
          <span className="font-mono text-[10px]">12 / 29</span>
        </MockField>
        <div
          className={`flex h-10 items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-colors duration-500 ${
            phase >= 4 ? "bg-[#2dd4a7]/15 text-[#5ef0c6]" : "bg-[#611aa8] text-white"
          }`}
        >
          {phase < 3 && t("Pay {amount}", { amount: price })}
          {phase === 3 && (
            <>
              <Spinner /> {t("Processing")}
            </>
          )}
          {phase >= 4 && (
            <>
              <CheckIcon /> {t("Paid")}
            </>
          )}
        </div>
        <p className="flex items-center justify-center gap-1.5 text-[10px] text-[#a59bb3]">
          <LockIcon className="h-3 w-3" /> {t("Payments by Stripe")}
        </p>
      </div>
    </PopupShell>
  );
}

function StripeCard({ channel, phase, t }) {
  const landed = phase >= 5;
  return (
    <div className="lp-float lp-bob p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-[12px] font-medium text-white/70">
          <ChannelIcon kind="stripe" className="h-4 w-4 text-[#a5a1ff]" /> {t("Your Stripe account")}
        </p>
        {landed ? <StatusPill tone="green">{t("Succeeded")}</StatusPill> : <StatusPill tone="gray">{t("Waiting")}</StatusPill>}
      </div>
      <p className={`mt-3 text-2xl font-semibold tabular-nums tracking-tight transition-[color,opacity] duration-500 sm:text-3xl ${landed ? "text-white" : "text-white/25"}`}>
        +{t.money(channel.amount, channel.currency)}
      </p>
      <p className="mt-1 text-[11px] text-white/40">{t("Direct charge, paid out by Stripe")}</p>
    </div>
  );
}

function DeliveryCard({ channel, phase, t }) {
  const done = phase >= FINAL;
  let body;
  if (channel.id === "discord") {
    body = (
      <div className="flex items-center gap-3">
        <BotAvatar className="h-8 w-8" />
        <div className="min-w-0 text-[12px]">
          <p className="font-semibold text-white">{t("Role {role} granted, DM sent", { role: "@VIP" })}</p>
          <p className="text-white/45">{t("By the quickpay bot")}</p>
        </div>
      </div>
    );
  } else if (channel.id === "website") {
    body = (
      <div className="text-[12px]">
        <p className="font-semibold text-white">{t("Order sent to {site}", { site: "pixelforge.dev" })}</p>
        <p className="text-white/45">{t("Stripe emails the receipt")}</p>
      </div>
    );
  } else {
    body = (
      <div className="text-[12px]">
        <p className="font-semibold text-white">{t("Payment received")}</p>
        <p className="text-white/45">{t("Stripe emails the receipt")}</p>
      </div>
    );
  }
  return (
    <div className={`lp-float lp-bob p-4 transition-opacity duration-700 ${done ? "" : "opacity-60"}`} style={{ "--bob-delay": "-3.5s" }}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-[12px] font-medium text-white/70">
          <ChannelIcon kind="bolt" className="h-4 w-4 text-[#d9c2ff]" /> {t("Delivered automatically")}
        </p>
        {done ? <StatusPill tone="violet">{t("Done")}</StatusPill> : <StatusPill tone="gray">{t("Waiting")}</StatusPill>}
      </div>
      <div className={`transition-opacity duration-500 ${done ? "opacity-100" : "opacity-25"}`}>{body}</div>
    </div>
  );
}

export default function HeroStage() {
  const t = useT();
  const reduced = useReducedMotion();
  const [ref, inView] = useInView({ threshold: 0.15 });
  const [state, setState] = useState({ index: 0, tick: 0, run: 0 });
  const [paused, setPaused] = useState(false);

  const playing = !reduced && !paused && inView;
  useTicker(playing, TICK, () =>
    setState((current) =>
      current.tick + 1 >= TICKS
        ? { index: (current.index + 1) % CHANNELS.length, tick: 0, run: current.run + 1 }
        : { ...current, tick: current.tick + 1 },
    ),
  );

  const channel = CHANNELS[state.index];
  const phase = reduced ? FINAL : Math.min(state.tick, FINAL);

  const Source = channel.id === "discord" ? DiscordSource : channel.id === "website" ? WebsiteSource : PageSource;

  return (
    <div ref={ref} data-parallax className="relative mx-auto max-w-[1180px]">
      <div className="relative z-30 flex items-center justify-center gap-2">
        {/* The hero only plays the three sales in turn; choosing one is the showcase's job, further down. */}
        <p className="flex h-10 items-center gap-2.5 rounded-full border border-white/10 bg-white/[0.04] px-4 text-[13px] font-medium text-white/75 backdrop-blur">
          <span className="sr-only">{t("Where the buyer pays")}: </span>
          <ChannelIcon kind={channel.id} className="h-3.5 w-3.5 text-[#d9c2ff]" />
          <span key={channel.id} className="lp-pop-in">{t(channel.label)}</span>
          <span className="ml-1 flex items-center gap-1.5" aria-hidden="true">
            {CHANNELS.map((item, index) => (
              <span
                key={item.id}
                className={`relative h-1 overflow-hidden rounded-full bg-white/15 transition-[width] duration-500 ${index === state.index ? "w-6" : "w-1.5"}`}
              >
                {index === state.index && !reduced ? (
                  <span key={state.run} className="lp-progress absolute inset-0 block bg-[#d9c2ff]" data-paused={!playing} style={{ "--dur": `${TICK * TICKS}ms` }} />
                ) : null}
              </span>
            ))}
          </span>
        </p>
        {!reduced && (
          <button
            type="button"
            onClick={() => setPaused((value) => !value)}
            aria-label={paused ? t("Play animation") : t("Pause animation")}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-white/60 outline-none backdrop-blur transition-colors hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]/70"
          >
            <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="currentColor" aria-hidden="true">
              {paused ? <path d="M5 3.5v9l7-4.5-7-4.5z" /> : <path d="M4.5 3.5h2.5v9H4.5zM9 3.5h2.5v9H9z" />}
            </svg>
          </button>
        )}
      </div>

      <div className="relative mt-6 sm:mt-6 lg:h-[400px]" aria-live="polite">
        <div className="pointer-events-none absolute left-[42%] top-[40%] hidden h-72 w-[36%] rounded-full bg-[#8b3dff]/30 blur-[90px] lg:block" aria-hidden="true" />

        <div key={`source-${channel.id}`} style={{ "--depth": -6 }} className="lp-depth lp-pop-in relative h-[240px] overflow-hidden rounded-2xl border border-white/10 shadow-[0_40px_90px_-30px_rgba(0,0,0,0.95)] sm:h-[300px] lg:absolute lg:left-0 lg:top-0 lg:h-[360px] lg:w-[54%]">
          <Source phase={phase} t={t} />
        </div>

        <div
          data-on={phase >= 2}
          style={{ "--depth": 12 }}
          className="lp-depth lp-swap relative z-20 mx-auto -mt-8 w-[88%] max-lg:data-[on=false]:transform-none max-lg:data-[on=false]:opacity-40 max-lg:data-[on=false]:blur-none max-w-[360px] sm:-mt-28 lg:absolute lg:left-[44%] lg:top-[44px] lg:mt-0 lg:w-[30%] lg:max-w-none"
        >
          <Checkout channel={channel} phase={phase} t={t} />
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:contents">
          <div style={{ "--depth": 20 }} className="lp-depth relative z-20 lg:absolute lg:right-0 lg:top-0 lg:w-[24%]">
            <StripeCard channel={channel} phase={phase} t={t} />
          </div>
          <div style={{ "--depth": 26 }} className="lp-depth relative z-30 lg:absolute lg:right-[1%] lg:top-[244px] lg:w-[31%]">
            <DeliveryCard channel={channel} phase={phase} t={t} />
          </div>
        </div>
      </div>
    </div>
  );
}
