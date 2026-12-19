"use client";

import { useEffect, useRef, useState } from "react";

import { useT } from "@/components/i18n/I18nProvider";
import { msg } from "@/lib/i18n";
import { AppTag, BotAvatar, BrowserChrome, ChannelIcon, CheckIcon, LockIcon, MockField, PopupShell, StatusPill } from "@/components/home/ui";

const STEPS = [
  {
    short: msg("Discord"),
    icon: "discord",
    title: msg("A member buys a role in Discord"),
    text: msg("They run /buy, pick a product and tap Pay now. No website needed."),
  },
  {
    short: msg("Website"),
    icon: "website",
    title: msg("A visitor buys on your website"),
    text: msg("Your checkout button opens the payment popup right on the page."),
  },
  {
    short: msg("Stripe"),
    icon: "stripe",
    title: msg("Stripe confirms the payment"),
    text: msg("The charge is created on your own Stripe account. quickpay only takes its platform fee."),
  },
  {
    short: msg("quickpay"),
    icon: "bolt",
    title: msg("quickpay records the sale"),
    text: msg("Straight from Stripe, never from the browser, so closing the tab cannot lose an order."),
  },
  {
    short: msg("Delivery"),
    icon: "code",
    title: msg("The right workflow runs"),
    text: msg("Discord buyers get their role and a DM. Your website gets a signed payment.completed event."),
  },
  {
    short: msg("Alert"),
    icon: "bell",
    title: msg("You hear about it"),
    text: msg("A sale alert lands in your Discord channel. Stripe pays out to your bank on its own schedule."),
  },
];

function DiscordStage({ t }) {
  return (
    <div className="lp-discord w-full max-w-md rounded-xl p-4 text-left">
      <p className="mb-3 flex items-center gap-1.5 pl-11 text-[12px] text-[#949ba4]">
        <span className="font-semibold text-[#dbdee1]">mira</span> {t("used")} <span className="rounded bg-[#5865f2]/30 px-1 text-[#c9cdfb]">/buy</span>
      </p>
      <div className="flex gap-3">
        <BotAvatar className="h-8 w-8" />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-[13px] font-semibold text-white">
            quickpay <AppTag />
          </p>
          <div className="lp-dc-card mt-1.5 p-3">
            <p className="text-[14px] font-semibold text-white">{t("Almost there")}</p>
            <p className="mt-1 text-[13px] text-[#dbdee1]">
              <span className="font-semibold">{t("VIP rank")}</span> · {t.money(9.99, "USD")}
            </p>
            <span className="mt-3 inline-flex items-center gap-1.5 rounded-[4px] bg-[#5865f2] px-4 py-1.5 text-[13px] font-medium text-white">
              <LockIcon /> {t("Pay now")}
            </span>
          </div>
          <p className="mt-1.5 text-[11px] text-[#949ba4]">{t("Only you can see this")}</p>
        </div>
      </div>
    </div>
  );
}

function WebsiteStage({ t }) {
  return (
    <BrowserChrome url="pixelforge.dev/pricing" tone="light" className="w-full max-w-md">
      <div className="relative h-[250px] bg-[#f6f5f9] p-4">
        <div className="h-3 w-24 rounded bg-black/10" />
        <div className="mt-2 h-2 w-40 rounded bg-black/[0.06]" />
        <div className="absolute inset-0 flex items-center justify-center bg-[#0d0a12]/45 p-4">
          <PopupShell shop="Pixelforge" className="w-full max-w-[260px]">
            <div className="space-y-2 p-3">
              <div className="flex justify-between text-[13px]">
                <span className="font-semibold">{t("Pro license")}</span>
                <span className="font-semibold tabular-nums">{t.money(24, "EUR")}</span>
              </div>
              <MockField>buyer@example.com</MockField>
              <div className="flex h-8 items-center justify-center rounded-lg bg-[#611aa8] text-[12px] font-semibold">
                {t("Pay {amount}", { amount: t.money(24, "EUR") })}
              </div>
            </div>
          </PopupShell>
        </div>
      </div>
    </BrowserChrome>
  );
}

function StripeStage({ t }) {
  const rows = [
    [t("Account"), t("Blockhaven (your Stripe account)")],
    [t("Charge type"), t("Direct charge")],
    [t("quickpay fee"), t.money(0.5, "USD")],
    [t("Event"), "checkout.session.completed"],
  ];
  return (
    <div className="w-full max-w-md rounded-xl border border-white/[0.08] bg-[#0c0c12] p-5 text-left">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-[12px] font-medium text-white/55">
          <ChannelIcon kind="stripe" className="h-4 w-4 text-[#a5a4ff]" /> Stripe
        </span>
        <StatusPill tone="green">
          <CheckIcon className="h-3 w-3" /> {t("Succeeded")}
        </StatusPill>
      </div>
      <p className="mt-4 text-4xl font-semibold tabular-nums tracking-tight text-white">{t.money(9.99, "USD")}</p>
      <p className="mt-1 text-[12px] text-white/40">{t("VIP rank")} · mira@example.com</p>
      <dl className="mt-5 divide-y divide-white/[0.06] border-t border-white/[0.06] text-[12px]">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 py-2">
            <dt className="text-white/40">{label}</dt>
            <dd className="truncate text-right font-medium text-white/80">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function RecordStage({ t }) {
  const rows = [
    { name: t("VIP rank"), place: "Discord", amount: t.money(9.99, "USD"), status: <StatusPill tone="violet">{t("Delivering")}</StatusPill>, fresh: true },
    { name: t("Pro license"), place: "pixelforge.dev", amount: t.money(24, "EUR"), status: <StatusPill tone="green">{t("Paid")}</StatusPill> },
    { name: t("Server booster kit"), place: "Discord", amount: t.money(4.99, "USD"), status: <StatusPill tone="green">{t("Delivered")}</StatusPill> },
    { name: t("Sticker pack"), place: "/p/sticker-pack", amount: t.money(49, "PLN"), status: <StatusPill tone="green">{t("Paid")}</StatusPill> },
  ];
  return (
    <div className="qp-dash w-full max-w-md overflow-hidden rounded-xl border border-white/[0.08] text-left">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
        <p className="text-[13px] font-semibold text-white">{t("Sales")}</p>
        <span className="text-[11px] text-white/40">{t("Today")}</span>
      </div>
      <ul>
        {rows.map((row) => (
          <li key={row.name} className={`flex items-center justify-between gap-3 border-b border-white/[0.04] px-4 py-3 last:border-0 ${row.fresh ? "bg-[#8b5cf6]/[0.08]" : ""}`}>
            <span className="min-w-0">
              <span className="block truncate text-[13px] font-medium text-white">{row.name}</span>
              <span className="block truncate text-[11px] text-white/40">{row.place}</span>
            </span>
            <span className="flex shrink-0 items-center gap-3">
              <span className="text-[13px] tabular-nums text-white/80">{row.amount}</span>
              {row.status}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function DeliveryStage({ t }) {
  return (
    <div className="grid w-full max-w-md gap-3 text-left">
      <div className="lp-discord rounded-xl p-4">
        <p className="mb-2 flex items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-[#949ba4]">
          <ChannelIcon kind="discord" className="h-3.5 w-3.5" /> Discord
        </p>
        <ul className="space-y-1.5 text-[13px]">
          <li className="flex items-center gap-2">
            <CheckIcon className="h-4 w-4 text-[#23a55a]" /> {t("Role {role} granted", { role: "@VIP" })}
          </li>
          <li className="flex items-center gap-2">
            <CheckIcon className="h-4 w-4 text-[#23a55a]" /> {t("DM sent with the order")}
          </li>
        </ul>
      </div>
      <div className="rounded-xl border border-white/[0.08] bg-[#09090c] p-4 font-mono text-[11.5px] leading-relaxed">
        <p className="mb-2 flex items-center gap-2 font-sans text-[11px] font-medium uppercase tracking-wider text-white/40">
          <ChannelIcon kind="website" className="h-3.5 w-3.5" /> {t("Your website")}
        </p>
        <p className="text-white/50">POST https://pixelforge.dev/api/quickpay</p>
        <p className="text-white/50">
          X-Quickpay-Event: <span className="text-[#c99bff]">payment.completed</span>
        </p>
        <p className="text-white/50">X-Quickpay-Signature: sha256=9f2c…</p>
        <p className="mt-1 text-emerald-300">200 OK</p>
      </div>
    </div>
  );
}

function AlertStage() {
  return (
    <div className="lp-discord w-full max-w-md rounded-xl p-4 text-left">
      <p className="mb-3 flex items-center gap-1.5 text-[14px] font-semibold text-white">
        <span className="text-lg leading-none text-[#80848e]">#</span> sales
      </p>
      {[
        { name: "Server booster kit", amount: "4.99 USD", time: "18:31", old: true },
        { name: "VIP rank", amount: "9.99 USD", time: "18:43" },
      ].map((item) => (
        <div key={item.time} className={`flex gap-3 ${item.old ? "mb-3 opacity-50" : ""}`}>
          <BotAvatar className="h-8 w-8" />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-[13px] font-semibold text-white">
              quickpay <AppTag /> <span className="text-[11px] font-normal text-[#949ba4]">{item.time}</span>
            </p>
            <div className="mt-1 rounded border-l-4 border-[#23a55a] bg-[#2b2d31] p-3">
              {/* Sale alerts are sent in English, as the Stripe webhook route writes them. */}
              <p className="text-[13px] font-semibold text-white">New sale</p>
              <p className="mt-0.5 text-[13px] text-[#dbdee1]">
                <strong>{item.name}</strong> sold for {item.amount}.
              </p>
              <p className="mt-1.5 text-[11px] text-[#949ba4]">quickpay</p>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

const VISUALS = [DiscordStage, WebsiteStage, StripeStage, RecordStage, DeliveryStage, AlertStage];

function Pipeline({ active, t }) {
  return (
    <div className="relative px-2">
      <div className="absolute left-[8.33%] right-[8.33%] top-[13px] h-px bg-white/10" aria-hidden="true">
        <div
          className="h-full origin-left bg-gradient-to-r from-[#611aa8] to-[#d9c2ff] transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none"
          style={{ transform: `scaleX(${active / (STEPS.length - 1)})` }}
        />
      </div>
      <ol className="relative grid grid-cols-6">
        {STEPS.map((step, index) => (
          <li key={step.short} className="flex flex-col items-center gap-2">
            <span
              className={`flex h-[27px] w-[27px] items-center justify-center rounded-full border transition-colors duration-500 ${
                index <= active ? "border-[#b66dff]/60 bg-[#1a0f2b] text-[#e3cfff]" : "border-white/10 bg-[#0b0b0f] text-white/30"
              }`}
            >
              <ChannelIcon kind={step.icon} className="h-3.5 w-3.5" />
            </span>
            <span className={`text-[10.5px] font-medium transition-colors duration-500 ${index === active ? "text-white" : "text-white/35"}`}>{t(step.short)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export default function SaleJourney() {
  const t = useT();
  const [active, setActive] = useState(0);
  const refs = useRef([]);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActive(Number(entry.target.dataset.step));
        }
      },
      { rootMargin: "-48% 0px -48% 0px" }
    );
    refs.current.forEach((node) => node && observer.observe(node));
    return () => observer.disconnect();
  }, []);

  return (
    <div className="relative mt-14 lg:mt-20 lg:grid lg:grid-cols-[0.85fr_1.15fr] lg:gap-16">
      <ol className="relative space-y-16 lg:space-y-0">
        {STEPS.map((step, index) => {
          const Visual = VISUALS[index];
          return (
            <li
              key={step.title}
              ref={(node) => {
                refs.current[index] = node;
              }}
              data-step={index}
              className="flex flex-col justify-center lg:min-h-[78vh]"
            >
              <div className={`transition-opacity duration-500 motion-reduce:transition-none lg:max-w-md ${index === active ? "lg:opacity-100" : "lg:opacity-30"}`}>
                <p className="font-mono text-xs tracking-[0.2em] text-[#c99bff]">
                  {String(index + 1).padStart(2, "0")} <span className="text-white/25">/ 06</span>
                </p>
                <h3 className="lp-h3 mt-3 text-white">{t(step.title)}</h3>
                <p className="mt-3 text-base leading-relaxed text-white/55">{t(step.text)}</p>
              </div>
              <div className="mt-7 flex justify-center rounded-2xl border border-white/[0.06] bg-white/[0.015] p-4 sm:p-6 lg:hidden">
                <Visual t={t} />
              </div>
            </li>
          );
        })}
      </ol>

      <div className="hidden lg:block">
        <div className="sticky top-[calc(50vh-280px)]">
          <div className="lp-frame overflow-hidden p-6">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-64" style={{ background: "radial-gradient(40rem 16rem at 50% 0%,rgba(139,61,255,0.18),transparent)" }} aria-hidden="true" />
            <Pipeline active={active} t={t} />
            <div className="relative mt-6 h-[420px]">
              {VISUALS.map((Visual, index) => (
                <div key={index} className="lp-swap absolute inset-0 flex items-center justify-center" data-on={index === active} aria-hidden={index !== active}>
                  <Visual t={t} />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
