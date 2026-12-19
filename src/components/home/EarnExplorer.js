"use client";

import { useId, useState } from "react";
import Link from "next/link";

import { useT } from "@/components/i18n/I18nProvider";
import { CURRENCIES } from "@/lib/currencies";
import { msg } from "@/lib/i18n";
import { AppTag, ArrowIcon, BotAvatar, CheckIcon, FakeQr, StatusPill } from "@/components/home/ui";

const TABS = [
  {
    id: "pages",
    label: msg("Product pages"),
    title: msg("A shop without a website"),
    text: msg("Every product can get its own page with a link and a QR code. Share it in a bio, a stream or a chat."),
    doc: "product-pages",
  },
  {
    id: "subs",
    label: msg("Subscriptions"),
    title: msg("Monthly or yearly Discord roles"),
    text: msg("Stripe bills members on your account. The role follows the subscription, and members manage it themselves."),
    doc: "role-subscriptions",
  },
  {
    id: "affiliates",
    label: msg("Affiliates"),
    title: msg("Partners who bring buyers"),
    text: msg("Give partners a referral link or code. quickpay tracks their commission after refunds, and you pay them yourself."),
    doc: "affiliates",
  },
  {
    id: "tips",
    label: msg("Tips and goals"),
    title: msg("Donations and fundraising"),
    text: msg("Pay what you want with suggested amounts, supporter names and messages, and a goal that fills up with every sale."),
    doc: "tips",
  },
  {
    id: "obs",
    label: msg("OBS alerts"),
    title: msg("Alerts on your stream"),
    text: msg("Tip alerts and a goal bar as browser sources for OBS and Streamlabs, with links and invites filtered out."),
    doc: "stream-overlays",
  },
];

function PagesVisual({ t }) {
  return (
    <div className="flex w-full items-center justify-center gap-6">
      <div className="w-[210px] shrink-0 rounded-[2rem] border border-white/15 bg-[#060608] p-2 shadow-[0_30px_80px_-30px_rgba(139,61,255,0.6)]">
        <div className="overflow-hidden rounded-[1.6rem] bg-[#0d0a12]">
          <div className="h-28" style={{ background: "radial-gradient(circle at 30% 30%,#f9a8d4,transparent 55%),radial-gradient(circle at 70% 60%,#b66dff,transparent 55%),#2a1640" }} />
          <div className="space-y-2 p-4">
            <p className="text-[10px] text-[#a59bb3]">Kasia Draws</p>
            <p className="text-sm font-semibold text-white">{t("Sticker pack")}</p>
            <p className="text-[11px] leading-snug text-[#a59bb3]">{t("Twelve holographic stickers, shipped as a download.")}</p>
            <p className="pt-1 text-lg font-semibold text-white">{t.money(49, "PLN")}</p>
            <div className="rounded-lg bg-[#611aa8] py-2 text-center text-[11px] font-semibold text-white">{t("Buy")}</div>
          </div>
        </div>
      </div>
      <div className="hidden w-48 space-y-3 sm:block">
        <div className="rounded-xl border border-white/10 bg-[#0b0b0f] p-3">
          <p className="text-[10px] uppercase tracking-wider text-white/35">{t("Link")}</p>
          <p className="mt-1 break-all font-mono text-[11px] text-white/80">quickpay.kotelek.dev/p/sticker-pack</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#0b0b0f] p-3">
          <FakeQr seed={3} className="w-full" />
          <p className="mt-2 text-center text-[10px] text-white/40">{t("QR code as a PNG")}</p>
        </div>
      </div>
    </div>
  );
}

function SubsVisual({ t }) {
  return (
    <div className="w-full max-w-md space-y-3">
      <div className="lp-discord rounded-xl p-4">
        <p className="mb-3 flex items-center gap-1.5 pl-11 text-[12px] text-[#949ba4]">
          <span className="font-semibold text-[#dbdee1]">mira</span> {t("used")} <span className="rounded bg-[#5865f2]/30 px-1 text-[#c9cdfb]">/subscriptions</span>
        </p>
        <div className="flex gap-3">
          <BotAvatar className="h-8 w-8" />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-[13px] font-semibold text-white">
              quickpay <AppTag />
            </p>
            <div className="lp-dc-card mt-1.5 space-y-2.5 p-3">
              {[
                { name: t("VIP monthly"), price: t("{price} a month", { price: t.money(4.99, "USD") }), when: t("Next payment on {date}", { date: t.date("2027-01-12T12:00:00Z", { day: "numeric", month: "short", timeZone: "UTC" }) }) },
                { name: t("Supporter yearly"), price: t("{price} a year", { price: t.money(39, "USD") }), when: t("Next payment on {date}", { date: t.date("2027-06-03T12:00:00Z", { day: "numeric", month: "short", timeZone: "UTC" }) }) },
              ].map((item) => (
                <div key={item.name} className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold text-white">{item.name}</p>
                    <p className="text-[11px] text-[#949ba4]">
                      {item.price} · {item.when}
                    </p>
                  </div>
                  <StatusPill tone="green">{t("subscription::Active")}</StatusPill>
                </div>
              ))}
              <span className="inline-flex rounded-[4px] bg-[#4e5058] px-3 py-1.5 text-[12px] font-medium text-white">{t("Manage subscription")}</span>
            </div>
          </div>
        </div>
      </div>
      <p className="flex items-center justify-center gap-2 text-[11px] text-white/40">
        <CheckIcon className="h-3.5 w-3.5 text-[#c99bff]" /> {t("Role removed automatically when a subscription ends")}
      </p>
    </div>
  );
}

function AffiliatesVisual({ t }) {
  const rows = [
    { name: "Alex", code: "ALEX", rate: "10%", sales: 14, owed: 18.4 },
    { name: "Maja", code: "MAJA", rate: "15%", sales: 9, owed: 23.9 },
  ];
  return (
    <div className="qp-dash w-full max-w-md overflow-hidden rounded-xl border border-white/[0.08]">
      <div className="flex items-end justify-between border-b border-white/[0.06] p-4">
        <div>
          <p className="qp-label">{t("OWED NOW")}</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-white">{t.money(42.3, "EUR")}</p>
        </div>
        <span className="rounded-md bg-[#7c3aed] px-3 py-1.5 text-[12px] font-semibold text-white">{t("Mark as paid")}</span>
      </div>
      <ul>
        {rows.map((row) => (
          <li key={row.code} className="flex items-center justify-between gap-3 border-b border-white/[0.04] px-4 py-3 last:border-0">
            <span className="min-w-0">
              <span className="block text-[13px] font-medium text-white">{row.name}</span>
              <span className="block font-mono text-[11px] text-white/40">pixelforge.dev/?ref={row.code}</span>
            </span>
            <span className="text-right text-[12px]">
              <span className="block tabular-nums text-white/80">{t.money(row.owed, "EUR")}</span>
              <span className="block text-white/40">
                {row.rate} · {t.n(row.sales, "{count} sale", "{count} sales")}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function TipsVisual({ t }) {
  const raised = 1240;
  const target = 2000;
  return (
    <div className="w-full max-w-md space-y-3">
      <div className="rounded-xl border border-white/[0.08] bg-[#0b0b0f] p-4">
        <div className="flex items-baseline justify-between">
          <p className="text-[13px] font-semibold text-white">{t("New stream PC")}</p>
          <p className="text-[12px] tabular-nums text-white/50">62%</p>
        </div>
        <div className="mt-2.5 h-2.5 overflow-hidden rounded-full bg-white/[0.06]">
          <div className="h-full w-[62%] rounded-full bg-gradient-to-r from-[#611aa8] via-[#b66dff] to-[#e3cfff]" />
        </div>
        <p className="mt-2 text-[12px] tabular-nums text-white/50">
          {t("{raised} of {target}", { raised: t.money(raised, "PLN"), target: t.money(target, "PLN") })}
        </p>
      </div>
      <div className="rounded-xl border border-[#2a2233] bg-[#0d0a12] p-4">
        <p className="text-[12px] text-[#a59bb3]">{t("Choose an amount")}</p>
        <div className="mt-2 grid grid-cols-4 gap-2">
          {[10, 20, 50].map((value) => (
            <span key={value} className={`rounded-lg border py-1.5 text-center text-[12px] font-semibold ${value === 20 ? "border-[#b66dff] bg-[#b66dff]/15 text-white" : "border-[#2a2233] text-white/70"}`}>
              {t.money(value, "PLN")}
            </span>
          ))}
          <span className="rounded-lg border border-[#2a2233] py-1.5 text-center text-[11px] text-white/50">{t("Other")}</span>
        </div>
        <div className="mt-3 space-y-2 text-[12px]">
          <p className="rounded-lg border border-[#2a2233] bg-[#17121f] px-3 py-2 text-white/80">Kasia</p>
          <p className="rounded-lg border border-[#2a2233] bg-[#17121f] px-3 py-2 text-white/80">{t("gg, great stream!")}</p>
        </div>
      </div>
    </div>
  );
}

function ObsVisual({ t }) {
  return (
    <div className="relative aspect-video w-full max-w-lg overflow-hidden rounded-xl border border-white/10" style={{ background: "radial-gradient(ellipse at 20% 80%,#1d3b2a,transparent 60%),radial-gradient(ellipse at 80% 20%,#2a1a4a,transparent 60%),#0a0d12" }}>
      <div className="absolute left-3 top-3 flex items-center gap-1.5 rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
        <span className="h-1.5 w-1.5 rounded-full bg-white" /> LIVE
      </div>
      <div className="lp-pop-in absolute left-1/2 top-[16%] w-[62%] -translate-x-1/2 overflow-hidden rounded-xl border border-[#b66dff]/40 bg-[#0d0a12]/90 p-3 text-center shadow-[0_20px_60px_-20px_rgba(182,109,255,0.7)]">
        <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#c99bff]">{t("New tip")}</p>
        <p className="mt-1 text-sm font-semibold text-white">
          Kasia · <span className="text-[#c99bff]">{t.money(20, "PLN")}</span>
        </p>
        <p className="mt-0.5 text-[11px] text-white/60">{t("gg, great stream!")}</p>
        <div className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-[#b66dff]" />
      </div>
      <div className="absolute inset-x-[8%] bottom-[9%] rounded-lg bg-black/60 p-2 backdrop-blur">
        <div className="flex justify-between text-[10px] text-white/70">
          <span>{t("New stream PC")}</span>
          <span className="tabular-nums">62%</span>
        </div>
        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
          <div className="h-full w-[62%] rounded-full bg-[#b66dff]" />
        </div>
      </div>
    </div>
  );
}

const VISUALS = { pages: PagesVisual, subs: SubsVisual, affiliates: AffiliatesVisual, tips: TipsVisual, obs: ObsVisual };

function Tiles({ t }) {
  return (
    <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <div className="lp-panel p-6">
        <div className="flex items-center gap-2">
          <span className="rounded-lg border border-dashed border-[#b66dff]/50 bg-[#b66dff]/10 px-2.5 py-1 font-mono text-[12px] font-semibold text-[#e3cfff]">SUMMER20</span>
          <span className="text-[13px] font-semibold text-emerald-300">-20%</span>
        </div>
        <p className="mt-1.5 font-mono text-[11px] text-white/35">{t("{used} of {max} uses", { used: 12, max: 50 })}</p>
        <h3 className="mt-5 text-[15px] font-semibold text-white">{t("Discount codes")}</h3>
        <p className="mt-1 text-[13px] leading-relaxed text-white/50">{t("Percentage or fixed amount, with usage limits. The last use can never be spent twice.")}</p>
      </div>
      <div className="lp-panel p-6">
        <div className="flex flex-wrap gap-1.5">
          {["BLIK", "Przelewy24", "Apple Pay", "Google Pay", t("Card")].map((name) => (
            <span key={name} className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] font-medium text-white/75">
              {name}
            </span>
          ))}
        </div>
        <h3 className="mt-5 text-[15px] font-semibold text-white">{t("Local payment methods")}</h3>
        <p className="mt-1 text-[13px] leading-relaxed text-white/50">{t("Buyers see the methods you turn on in Stripe that fit their country and currency.")}</p>
      </div>
      <div className="lp-panel overflow-hidden p-6">
        <div className="lp-marquee -mx-6">
          <div className="ticker-track gap-1.5">
            {[0, 1].map((half) => (
              <div key={half} className="flex shrink-0 gap-1.5 pr-1.5" aria-hidden={half === 1}>
                {CURRENCIES.map((currency) => (
                  <span key={currency.code} className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 font-mono text-[11px] font-semibold text-white/60">
                    {currency.code}
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>
        <h3 className="mt-5 text-[15px] font-semibold text-white">{t.n(CURRENCIES.length, "{count} currency", "{count} currencies")}</h3>
        <p className="mt-1 text-[13px] leading-relaxed text-white/50">{t("Price each product in its own currency. Stripe settles each one in its own.")}</p>
      </div>
      <div className="lp-panel p-6">
        <p className="flex items-center gap-2 font-mono text-[12px] text-white/80">
          QP-7F3K-<span className="rounded bg-white/10 px-1 text-transparent">X9X9</span>
        </p>
        <p className="mt-1.5 font-mono text-[11px] text-white/35">{t.n(214, "{count} codes left", "{count} codes left")}</p>
        <h3 className="mt-5 text-[15px] font-semibold text-white">{t("Unique codes")}</h3>
        <p className="mt-1 text-[13px] leading-relaxed text-white/50">{t("Upload license keys or gift codes. Each buyer gets one, and no code is sent twice.")}</p>
      </div>
    </div>
  );
}

export default function EarnExplorer() {
  const t = useT();
  const [active, setActive] = useState(TABS[0].id);
  const base = useId();
  const tab = TABS.find((item) => item.id === active);
  const Visual = VISUALS[active];

  const onKeyDown = (event) => {
    const index = TABS.findIndex((item) => item.id === active);
    const step = event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : event.key === "ArrowUp" || event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = TABS[(index + step + TABS.length) % TABS.length];
    setActive(next.id);
    document.getElementById(`${base}-tab-${next.id}`)?.focus();
  };

  return (
    <>
      <div className="lp-panel grid grid-cols-1 overflow-hidden lg:grid-cols-[0.8fr_1.2fr]">
        <div className="min-w-0 border-b border-white/[0.06] p-3 lg:border-b-0 lg:border-r lg:p-4">
          <div role="tablist" aria-label={t("More ways to earn")} aria-orientation="vertical" onKeyDown={onKeyDown} className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
            {TABS.map((item) => {
              const selected = item.id === active;
              return (
                <button
                  key={item.id}
                  id={`${base}-tab-${item.id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`${base}-panel`}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setActive(item.id)}
                  className={`shrink-0 rounded-xl px-4 py-3 text-left outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-[#b66dff]/70 lg:py-4 ${
                    selected ? "bg-white/[0.06] text-white" : "text-white/50 hover:bg-white/[0.03] hover:text-white/80"
                  }`}
                >
                  <span className="block whitespace-nowrap text-sm font-semibold">{t(item.label)}</span>
                  <span className={`mt-1 hidden text-[13px] leading-relaxed text-white/50 ${selected ? "lg:block" : ""}`}>{t(item.text)}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div id={`${base}-panel`} role="tabpanel" aria-labelledby={`${base}-tab-${active}`} className="relative flex min-h-[460px] min-w-0 flex-col p-6 sm:p-8">
          <div className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(36rem 20rem at 60% 40%,rgba(139,61,255,0.13),transparent)" }} aria-hidden="true" />
          <div className="relative">
            <h3 className="lp-h3 text-white">{t(tab.title)}</h3>
            <p className="mt-2 max-w-lg text-[15px] leading-relaxed text-white/55 lg:hidden">{t(tab.text)}</p>
          </div>
          <div key={active} className="lp-pop-in relative mt-8 flex flex-1 items-center justify-center">
            <Visual t={t} />
          </div>
          <Link href={`/docs#${tab.doc}`} className="relative mt-8 inline-flex w-fit items-center gap-1.5 rounded text-sm font-medium text-[#c99bff] outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]/60">
            {t("Read how it works")} <ArrowIcon />
          </Link>
        </div>
      </div>
      <Tiles t={t} />
    </>
  );
}
