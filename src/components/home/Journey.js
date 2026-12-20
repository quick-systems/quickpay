"use client";

import { useEffect, useRef, useState } from "react";

import { useT } from "@/components/i18n/I18nProvider";
import { msg } from "@/lib/i18n";
import { usePinnedProgress } from "@/components/home/hooks";
import { AppTag, BotAvatar, ChannelIcon, CheckIcon, LockIcon, MockField, PopupShell, StatusPill } from "@/components/home/ui";

const STEPS = [
  {
    short: msg("journey::Checkout"),
    icon: "user",
    title: msg("The buyer checks out."),
    text: msg("From Discord, your website or a product page, into one checkout."),
  },
  {
    short: msg("Stripe"),
    icon: "stripe",
    title: msg("Stripe confirms."),
    text: msg("A direct charge on your Stripe account."),
  },
  {
    short: msg("Record"),
    icon: "bolt",
    title: msg("quickpay records the sale."),
    text: msg("Straight from Stripe, never from the browser, so closing the tab cannot lose an order."),
  },
  {
    short: msg("Deliver"),
    icon: "code",
    title: msg("Delivery runs itself."),
    text: msg("Roles and DMs in Discord, a signed event to your website."),
  },
  {
    short: msg("Alert"),
    icon: "bell",
    title: msg("You hear about it."),
    text: msg("A sale alert lands in your Discord channel."),
  },
];

const METHODS = ["Card", "Apple Pay", "Google Pay", "BLIK", "Przelewy24"];

const ORIGINS = [
  { kind: "discord", label: "/buy" },
  { kind: "website", label: msg("Website button") },
  { kind: "page", label: msg("Product page") },
];

function PayStage({ t }) {
  return (
    <div className="flex w-full max-w-sm flex-col items-center">
      {/* Icon over label: three origins share a phone-width row, so a label wraps to a second line instead of being cut. */}
      <div className="grid w-full grid-cols-3 gap-1.5">
        {ORIGINS.map((origin, index) => (
          <span
            key={origin.kind}
            className={`flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl border px-1.5 py-2 text-center text-[11px] font-medium leading-tight ${
              index === 0 ? "border-[#5865f2]/50 bg-[#5865f2]/15 text-[#c9cdfb]" : "border-white/10 bg-white/[0.03] text-white/55"
            }`}
          >
            <ChannelIcon kind={origin.kind} className="h-3.5 w-3.5 shrink-0" />
            <span>{index === 0 ? origin.label : t(origin.label)}</span>
          </span>
        ))}
      </div>
      <span className="my-2 h-5 w-px bg-gradient-to-b from-[#5865f2]/60 to-[#b66dff]/60" aria-hidden="true" />
    <PopupShell shop="Blockhaven" className="w-full text-left">
      <div className="space-y-3 p-4">
        <div className="flex items-baseline justify-between">
          <p className="text-sm font-semibold">{t("VIP rank")}</p>
          <p className="text-lg font-semibold tabular-nums">{t.money(9.99, "USD")}</p>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {METHODS.map((method, index) => (
            <span
              key={method}
              className={`truncate rounded-lg border px-0.5 py-2 text-center text-[11px] font-medium min-[360px]:px-2 ${
                index === 0 ? "border-[#b66dff]/60 bg-[#b66dff]/10 text-white" : "border-[#2a2233] bg-[#17121f] text-[#a59bb3]"
              }`}
            >
              {method === "Card" ? t("Card") : method}
            </span>
          ))}
          <span className="rounded-lg border border-dashed border-[#2a2233] px-2 py-2 text-center text-[11px] text-[#a59bb3]">{t("and more")}</span>
        </div>
        <MockField>mira@example.com</MockField>
        <MockField>4242 4242 4242 4242</MockField>
        <div className="lp-pulse-ring flex h-10 items-center justify-center gap-2 rounded-lg bg-[#611aa8] text-sm font-semibold">
          <LockIcon /> {t("Pay {amount}", { amount: t.money(9.99, "USD") })}
        </div>
      </div>
    </PopupShell>
    </div>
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
            <dt className="shrink-0 text-white/40">{label}</dt>
            <dd className="min-w-0 text-right font-medium text-white/80 [overflow-wrap:anywhere]">{value}</dd>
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
              <span className="block text-[13px] font-medium leading-snug text-white">{row.name}</span>
              <span className="block text-[11px] text-white/40 [overflow-wrap:anywhere]">{row.place}</span>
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
      <div className="rounded-xl border border-white/[0.08] bg-[#0c0b10] p-4">
        <p className="mb-2 flex items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-white/40">
          <ChannelIcon kind="website" className="h-3.5 w-3.5" /> {t("Your website")}
        </p>
        <ul className="space-y-1.5 text-[13px] text-white/85">
          <li className="flex items-center gap-2">
            <CheckIcon className="h-4 w-4 text-emerald-300" /> {t("Order sent to {site}", { site: "pixelforge.dev" })}
          </li>
          <li className="flex items-center gap-2">
            <CheckIcon className="h-4 w-4 text-emerald-300" /> {t("Stripe emailed the receipt")}
          </li>
        </ul>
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

const VISUALS = [PayStage, StripeStage, RecordStage, DeliveryStage, AlertStage];
const N = STEPS.length;
// Each stage holds for the first part of its share of the scroll, then the track glides to the next one.
const HOLD = 0.5;
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

function position(p) {
  const raw = p * N;
  const index = Math.min(N - 1, Math.floor(raw));
  if (index >= N - 1) return N - 1;
  return index + ease((raw - index - HOLD) / (1 - HOLD));
}

function StepText({ step, t, size = "lg" }) {
  return (
    <>
      <p className="font-mono text-xs tabular-nums tracking-[0.2em] text-[#d9c2ff]">
        {String(STEPS.indexOf(step) + 1).padStart(2, "0")} <span className="text-white/25">/ {String(N).padStart(2, "0")}</span>
      </p>
      <h3 className={`${size === "lg" ? "lp-h2-stage" : "lp-h3"} lp-ink mt-3`}>{t(step.title)}</h3>
      <p className={`mt-3 max-w-xl text-white/55 ${size === "lg" ? "text-lg" : "text-base"}`}>{t(step.text)}</p>
    </>
  );
}

export default function Journey() {
  const t = useT();
  const [active, setActive] = useState(0);
  const sectionRef = usePinnedProgress((p, node) => {
    const f = position(p);
    node.style.setProperty("--p", (f / (N - 1)).toFixed(4));
    const track = node.querySelector("[data-track]");
    const stations = track?.children;
    if (track && stations?.length > 1) {
      const pitch = stations[1].offsetLeft - stations[0].offsetLeft;
      const x = track.parentElement.clientWidth / 2 - stations[0].offsetWidth / 2 - f * pitch;
      track.style.transform = `translate3d(${x.toFixed(1)}px, 0, 0)`;
    }
    const next = Math.round(f);
    setActive((current) => (current === next ? current : next));
  });

  const jump = (index) => {
    const node = sectionRef.current;
    if (!node) return;
    const total = node.offsetHeight - window.innerHeight;
    const top = node.getBoundingClientRect().top + window.scrollY;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: top + ((index + HOLD / 2) / N) * total, behavior: smooth ? "smooth" : "auto" });
  };

  return (
    <>
      {/* Wide screens: one pinned stage, the track slides as you scroll. */}
      <div ref={sectionRef} className="relative hidden h-[460vh] lg:motion-safe:block">
        <div className="sticky top-0 flex h-screen flex-col overflow-hidden pb-10 pt-20">
          <div className="lp-glow left-1/2 top-1/2 h-[26rem] w-[44rem] -translate-x-1/2 bg-[#8b3dff]/20" aria-hidden="true" />
          <div className="relative mx-auto grid w-full max-w-6xl grid-cols-[1fr_auto] items-end gap-10 px-6">
            <div className="relative min-h-[11.5rem]" aria-live="polite">
              {STEPS.map((step, index) => (
                <div key={step.short} data-on={active === index} className="lp-swap absolute inset-x-0 bottom-0" aria-hidden={active !== index}>
                  <StepText step={step} t={t} />
                </div>
              ))}
            </div>
            <p className={`pb-2 text-right font-mono text-[11px] uppercase tracking-[0.2em] text-white/35 transition-opacity duration-500 ${active === N - 1 ? "opacity-0" : ""}`}>{t("Keep scrolling")}</p>
          </div>

          <div className="relative mt-8 min-h-0 flex-1">
            <div data-track className="absolute inset-y-0 left-0 flex items-center gap-12 will-change-transform">
              {VISUALS.map((Visual, index) => (
                <div
                  key={STEPS[index].short}
                  data-on={active === index}
                  className="lp-station flex h-full max-h-[440px] w-[500px] shrink-0 items-center justify-center rounded-[1.75rem] border border-white/[0.08] bg-gradient-to-b from-white/[0.05] to-white/[0.01] p-8 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                  aria-hidden={active !== index}
                >
                  <Visual t={t} />
                </div>
              ))}
            </div>
          </div>

          <div className="relative mx-auto mt-8 w-full max-w-3xl px-6">
            <div className="absolute inset-x-6 top-[15px] h-px bg-white/10" aria-hidden="true" />
            <div className="lp-journey-rail-fill absolute inset-x-6 top-[15px] h-px bg-gradient-to-r from-[#8b3dff] via-[#b66dff] to-[#e879f9]" aria-hidden="true" />
            <ol className="relative flex justify-between">
              {STEPS.map((step, index) => (
                <li key={step.short}>
                  <button
                    type="button"
                    onClick={() => jump(index)}
                    aria-current={active === index ? "step" : undefined}
                    className="group flex flex-col items-center gap-2 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[#b66dff]/70"
                  >
                    <span
                      className={`flex h-8 w-8 items-center justify-center rounded-full border transition-[background-color,border-color,color,transform] duration-500 ${
                        index <= active ? "border-[#b66dff]/70 bg-[#1a1026] text-[#e3cfff]" : "border-white/15 bg-black text-white/40"
                      } ${index === active ? "scale-110" : ""}`}
                    >
                      <ChannelIcon kind={step.icon} className="h-3.5 w-3.5" />
                    </span>
                    <span className={`text-[12px] font-medium transition-colors ${index === active ? "text-white" : "text-white/40 group-hover:text-white/70"}`}>{t(step.short)}</span>
                  </button>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>

      {/* Phones, tablets and reduced motion: the same story down a timeline that follows the scroll. */}
      <StackedJourney t={t} />
    </>
  );
}

// The stage crossing a band just above the middle of the screen is the active one: its node lights up and the rail
// fills down to it. One IntersectionObserver, no scroll handlers; scrolling back up walks the stages back.
function StackedJourney({ t }) {
  const [active, setActive] = useState(0);
  const listRef = useRef(null);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const items = [...list.querySelectorAll("[data-stage]")];
    const inBand = new Set();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) inBand.add(entry.target);
          else inBand.delete(entry.target);
        }
        const last = items.filter((item) => inBand.has(item)).at(-1);
        if (last) setActive(Number(last.dataset.stage));
      },
      { rootMargin: "-38% 0px -52% 0px" }
    );
    items.forEach((item) => observer.observe(item));
    return () => observer.disconnect();
  }, []);

  return (
    <ol ref={listRef} className="mx-auto max-w-3xl px-5 sm:px-6 lg:motion-safe:hidden">
      {STEPS.map((step, index) => {
        const Visual = VISUALS[index];
        const on = index === active;
        return (
          <li key={step.short} data-stage={index} data-on={on} data-past={index < active} className="lp-jstage relative grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3 pb-12 last:pb-0 sm:gap-x-6">
            <span className="lp-jnode relative z-10 flex h-8 w-8 items-center justify-center rounded-full border" aria-hidden="true">
              <ChannelIcon kind={step.icon} className="h-3.5 w-3.5" />
            </span>
            {index < N - 1 && (
              <span className="lp-jlink absolute bottom-1 left-[15px] top-10 w-[2px] overflow-hidden rounded-full bg-white/[0.08]" aria-hidden="true">
                <span className="block h-full w-full origin-top bg-gradient-to-b from-[#b66dff] to-[#8b3dff]" />
              </span>
            )}
            <div className="lp-jtext min-w-0 pt-1">
              <StepText step={step} t={t} size="md" />
            </div>
            {/* Phones give the demo the full width; the rail runs on behind its opaque card. */}
            <div className="lp-jvisual relative z-[1] col-span-2 mt-5 flex justify-center rounded-[1.25rem] border border-white/[0.08] bg-[#0a0a0e] bg-gradient-to-b from-white/[0.05] to-white/[0.01] p-3 min-[360px]:p-4 sm:col-span-1 sm:col-start-2 sm:p-6">
              <Visual t={t} />
            </div>
          </li>
        );
      })}
    </ol>
  );
}
