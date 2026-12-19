"use client";

import { useState } from "react";

import { useT } from "@/components/i18n/I18nProvider";
import { useReducedMotion } from "@/lib/browser-state";
import { msg } from "@/lib/i18n";
import { useInView, useTicker } from "@/components/home/hooks";
import { BotAvatar, BrowserChrome, ChannelIcon, CheckIcon, FakeQr, LockIcon, MockField, PopupShell, Spinner, StatusPill } from "@/components/home/ui";

const CHANNELS = [
  { key: "discord", short: msg("Discord"), label: msg("Discord server"), product: msg("VIP rank"), amount: 9.99, currency: "USD", shop: "Blockhaven" },
  { key: "website", short: msg("Website"), label: msg("Your website"), product: msg("Pro license"), amount: 24, currency: "EUR", shop: "Pixelforge" },
  { key: "page", short: msg("Product page"), label: msg("Product page"), product: msg("Sticker pack"), amount: 49, currency: "PLN", shop: "Kasia Draws" },
];

// Ticks per channel: picked, paying, paid, delivered (held for two ticks).
const PHASES = [0, 1, 2, 3, 3];

// Connector paths in a 1000 x 560 box: three channels on the left, checkout in the middle, results on the right.
const IN_PATHS = ["M262 96 C 320 96, 330 250, 372 268", "M262 282 C 310 282, 330 280, 372 280", "M262 466 C 320 466, 330 312, 372 292"];
const OUT_PATHS = ["M628 262 C 670 252, 680 168, 738 160", "M628 300 C 670 310, 680 392, 738 400"];

function Connectors({ active, phase }) {
  return (
    <svg viewBox="0 0 1000 560" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 hidden h-full w-full lg:block" aria-hidden="true">
      <defs>
        <linearGradient id="lp-beam-grad" x1="0" x2="1">
          <stop offset="0" stopColor="#b66dff" stopOpacity="0.2" />
          <stop offset="1" stopColor="#d9c2ff" />
        </linearGradient>
      </defs>
      {IN_PATHS.map((d, index) => (
        <g key={d}>
          <path d={d} stroke="rgb(255 255 255 / 0.08)" strokeWidth="1" fill="none" vectorEffect="non-scaling-stroke" />
          {index === active && phase <= 1 && (
            <path d={d} stroke="url(#lp-beam-grad)" strokeWidth="1.5" fill="none" vectorEffect="non-scaling-stroke" className="lp-beam" />
          )}
        </g>
      ))}
      {OUT_PATHS.map((d, index) => (
        <g key={d}>
          <path d={d} stroke="rgb(255 255 255 / 0.08)" strokeWidth="1" fill="none" vectorEffect="non-scaling-stroke" />
          {((index === 0 && phase >= 2) || (index === 1 && phase >= 3)) && (
            <path d={d} stroke="url(#lp-beam-grad)" strokeWidth="1.5" fill="none" vectorEffect="non-scaling-stroke" className="lp-beam" />
          )}
        </g>
      ))}
    </svg>
  );
}

function ChannelCard({ channel, active, onSelect, children }) {
  const t = useT();
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={active}
      className={`group block w-full rounded-2xl border p-3 text-left outline-none transition-[opacity,transform,border-color,box-shadow] duration-500 focus-visible:ring-2 focus-visible:ring-[#b66dff]/70 ${
        active
          ? "border-[#b66dff]/45 bg-[#0f0b16] opacity-100 shadow-[0_20px_60px_-25px_rgba(139,61,255,0.7)]"
          : "border-white/[0.08] bg-[#0a0a0d] opacity-60 hover:opacity-90"
      }`}
    >
      <span className="mb-2.5 flex items-center gap-2 px-0.5 text-[11px] font-medium text-white/55">
        <ChannelIcon kind={channel.key} className={`h-3.5 w-3.5 ${active ? "text-[#c99bff]" : ""}`} />
        {t(channel.label)}
      </span>
      {children}
    </button>
  );
}

function DiscordMini({ t }) {
  return (
    <div className="lp-discord rounded-lg p-2.5 text-[11px]">
      <div className="flex items-center gap-2">
        <span className="h-5 w-5 rounded-full bg-[#5865f2]/70" aria-hidden="true" />
        <span className="font-semibold text-white">mira</span>
        <span className="rounded bg-[#1e1f22] px-1.5 py-0.5 font-mono text-[10px] text-[#c9cdfb]">/buy</span>
      </div>
      <div className="lp-dc-card mt-2 p-2">
        <p className="font-semibold text-white">{t("Shop")}</p>
        <p className="mt-1 flex justify-between text-[#dbdee1]">
          <span>{t("VIP rank")}</span>
          <span className="text-[#949ba4]">{t.money(9.99, "USD")}</span>
        </p>
        <p className="mt-0.5 flex justify-between text-[#949ba4]">
          <span>{t("Server booster kit")}</span>
          <span>{t.money(4.99, "USD")}</span>
        </p>
      </div>
    </div>
  );
}

function WebsiteMini({ t }) {
  return (
    <BrowserChrome url="pixelforge.dev/pricing" className="!rounded-lg">
      <div className="flex items-center justify-between gap-2 p-2.5">
        <div>
          <p className="text-[11px] font-semibold text-white">{t("Pro license")}</p>
          <p className="text-[10px] text-white/40">{t("Lifetime updates")}</p>
        </div>
        <span className="rounded-md bg-[#611aa8] px-2 py-1 text-[10px] font-semibold text-white">{t("Buy")}</span>
      </div>
    </BrowserChrome>
  );
}

function PageMini({ t }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-white/[0.07] bg-white/[0.02] p-2.5">
      <FakeQr seed={11} className="h-12 w-12 shrink-0" />
      <div className="min-w-0">
        <p className="text-[11px] font-semibold text-white">{t("Sticker pack")}</p>
        <p className="truncate font-mono text-[10px] text-white/40">/p/sticker-pack</p>
      </div>
    </div>
  );
}

function Checkout({ channel, phase, t }) {
  const price = t.money(channel.amount, channel.currency);
  return (
    <PopupShell shop={channel.shop} className="w-full">
      <div className="space-y-3 p-4">
        <div className="flex items-baseline justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{t(channel.product)}</p>
            <p className="text-[11px] text-[#a59bb3]">{t("Order summary")}</p>
          </div>
          <p className="text-lg font-semibold tabular-nums">{price}</p>
        </div>
        <div className="space-y-2">
          <MockField>buyer@example.com</MockField>
          <MockField className="flex items-center justify-between">
            <span>4242 4242 4242 4242</span>
            <span className="font-mono text-[10px]">12 / 29</span>
          </MockField>
        </div>
        <div
          className={`flex h-10 items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-colors duration-300 ${
            phase >= 2 ? "bg-[#2dd4a7]/15 text-[#5ef0c6]" : "bg-[#611aa8] text-white"
          }`}
        >
          {phase === 0 && t("Pay {amount}", { amount: price })}
          {phase === 1 && (
            <>
              <Spinner /> {t("Processing")}
            </>
          )}
          {phase >= 2 && (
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

function Delivery({ channel, t }) {
  if (channel.key === "discord") {
    return (
      <div className="lp-discord rounded-lg p-2.5 text-[11px]">
        <div className="flex items-center gap-2">
          <BotAvatar className="h-5 w-5" />
          <span className="font-semibold text-white">quickpay</span>
        </div>
        <p className="mt-1.5 font-semibold text-white">{t("Payment complete")}</p>
        <p className="mt-0.5 text-[#b5bac1]">{t("Role {role} granted, DM sent", { role: "@VIP" })}</p>
      </div>
    );
  }
  if (channel.key === "website") {
    return (
      <div className="rounded-lg border border-white/[0.07] bg-black/40 p-2.5 font-mono text-[10.5px] leading-relaxed">
        <p className="text-white/45">POST /api/quickpay</p>
        <p className="text-[#c99bff]">payment.completed</p>
        <p className="text-emerald-300">200 OK</p>
      </div>
    );
  }
  return (
    <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-2.5 text-[11px]">
      <p className="font-semibold text-white">{t("Thank you page shown")}</p>
      <p className="mt-0.5 text-white/45">{t("Stripe emailed the receipt")}</p>
    </div>
  );
}

export default function HeroVisual() {
  const t = useT();
  const reduced = useReducedMotion();
  const [ref, inView] = useInView({ threshold: 0.2 });
  const [state, setState] = useState({ channel: 0, tick: 0 });

  useTicker(inView && !reduced, 1500, () =>
    setState(({ channel, tick }) => (tick + 1 >= PHASES.length ? { channel: (channel + 1) % CHANNELS.length, tick: 0 } : { channel, tick: tick + 1 }))
  );

  const phase = reduced ? 3 : PHASES[state.tick];
  const channel = CHANNELS[state.channel];
  const select = (index) => setState({ channel: index, tick: 0 });
  const minis = [DiscordMini, WebsiteMini, PageMini];

  return (
    <div ref={ref} className="relative mx-auto w-full max-w-6xl">
      {/* Phone and tablet: channel tabs, then the checkout and its outcome. */}
      <div className="lg:hidden">
        <div role="group" aria-label={t("Where buyers pay")} className="mx-auto flex w-fit gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1">
          {CHANNELS.map((item, index) => (
            <button
              key={item.key}
              type="button"
              aria-pressed={index === state.channel}
              onClick={() => select(index)}
              className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[11.5px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#b66dff]/70 ${
                index === state.channel ? "bg-white/10 text-white" : "text-white/50"
              }`}
            >
              <ChannelIcon kind={item.key} className="h-3.5 w-3.5" />
              {t(item.short)}
            </button>
          ))}
        </div>
        <div className="mx-auto mt-6 max-w-sm">
          <Checkout channel={channel} phase={phase} t={t} />
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div className={`lp-swap rounded-xl border border-white/[0.08] bg-[#0a0a0d] p-3`} data-on={phase >= 2}>
              <p className="text-[10px] font-medium uppercase tracking-wider text-white/40">{t("Your Stripe account")}</p>
              <p className="mt-1 text-sm font-semibold text-emerald-300">+{t.money(channel.amount, channel.currency)}</p>
            </div>
            <div className="lp-swap" data-on={phase >= 3}>
              <Delivery channel={channel} t={t} />
            </div>
          </div>
        </div>
      </div>

      {/* Desktop: a pipeline from three channels through one checkout to the seller's Stripe and automation. */}
      <div className="relative hidden h-[560px] lg:block">
        <Connectors active={state.channel} phase={phase} />

        <div className="absolute left-0 top-0 flex h-full w-[26.2%] flex-col justify-between py-2">
          {CHANNELS.map((item, index) => {
            const Mini = minis[index];
            return (
              <ChannelCard key={item.key} channel={item} active={index === state.channel} onSelect={() => select(index)}>
                <Mini t={t} />
              </ChannelCard>
            );
          })}
        </div>

        <div className="absolute left-[37.2%] top-1/2 w-[25.6%] -translate-y-1/2">
          <div className="pointer-events-none absolute -inset-16 rounded-full bg-[#8b3dff]/20 blur-3xl" aria-hidden="true" />
          <p className="relative mb-3 text-center font-mono text-[10px] uppercase tracking-[0.25em] text-white/35">{t("One checkout")}</p>
          <div className="relative">
            <Checkout channel={channel} phase={phase} t={t} />
          </div>
        </div>

        <div className="absolute right-0 top-0 flex h-full w-[26.2%] flex-col justify-center gap-[72px]">
          <div className={`rounded-2xl border bg-[#0a0a0d] p-4 transition-[border-color,box-shadow] duration-500 ${phase >= 2 ? "border-emerald-400/25 shadow-[0_20px_60px_-30px_rgba(52,211,153,0.5)]" : "border-white/[0.08]"}`}>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-[11px] font-medium text-white/55">
                <ChannelIcon kind="stripe" className="h-3.5 w-3.5 text-[#a5a4ff]" />
                {t("Your Stripe account")}
              </span>
              {phase >= 2 ? <StatusPill tone="green">{t("Succeeded")}</StatusPill> : <StatusPill tone="gray">{t("Waiting")}</StatusPill>}
            </div>
            <p className={`mt-3 text-2xl font-semibold tabular-nums tracking-tight transition-colors duration-500 ${phase >= 2 ? "text-white" : "text-white/20"}`}>
              +{t.money(channel.amount, channel.currency)}
            </p>
            <p className="mt-1 text-[11px] text-white/40">{t("Direct charge, paid out by Stripe")}</p>
          </div>
          <div className={`rounded-2xl border bg-[#0a0a0d] p-4 transition-[border-color] duration-500 ${phase >= 3 ? "border-[#b66dff]/35" : "border-white/[0.08]"}`}>
            <span className="mb-2.5 flex items-center justify-between gap-2 text-[11px] font-medium text-white/55">
              <span className="flex items-center gap-2">
                <ChannelIcon kind="bolt" className="h-3.5 w-3.5 text-[#c99bff]" />
                {t("Delivered automatically")}
              </span>
              {phase < 3 && <StatusPill tone="gray">{t("Waiting")}</StatusPill>}
            </span>
            <div className={`transition-opacity duration-500 ${phase >= 3 ? "opacity-100" : "opacity-25"}`}>
              <Delivery channel={channel} t={t} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
