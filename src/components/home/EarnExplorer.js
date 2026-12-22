"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";

import { useT } from "@/components/i18n/I18nProvider";
import { msg } from "@/lib/i18n";
import { useInView, useSequence } from "@/components/home/hooks";
import { AppTag, ArrowIcon, BotAvatar, CheckIcon, FakeQr, MockField, Spinner, StatusPill } from "@/components/home/ui";

const TABS = [
  { id: "pages", label: msg("Product pages"), text: msg("A page, a link and a QR code for every product. No website needed."), doc: "product-pages" },
  { id: "subs", label: msg("Subscriptions"), text: msg("Monthly or yearly roles. The role leaves when the subscription ends."), doc: "role-subscriptions" },
  { id: "affiliates", label: msg("Affiliates"), text: msg("Referral links and codes, with commission counted after refunds. You pay partners yourself."), doc: "affiliates" },
  { id: "tips", label: msg("Tips"), text: msg("Pay what you want, with suggested amounts, supporter names and messages."), doc: "tips" },
  { id: "goals", label: msg("Fundraising"), text: msg("A goal that fills up with every tip."), doc: "tips" },
  { id: "obs", label: msg("Stream alerts"), text: msg("Tip alerts and a goal bar as browser sources for OBS and Streamlabs."), doc: "stream-overlays" },
  { id: "codes", label: msg("Discount codes"), text: msg("Percent or fixed amount off, with an expiry date and a use limit."), doc: "discount-codes" },
];

const button =
  "transition-colors";

function PagesVisual({ t }) {
  const run = useSequence();
  const [state, setState] = useState("idle");
  const buy = () => {
    setState("busy");
    run([
      [900, () => setState("paid")],
      [3200, () => setState("idle")],
    ]);
  };
  return (
    <div className="flex w-full items-center justify-center gap-6 sm:gap-8">
      <div className="w-[230px] shrink-0 rounded-[2.2rem] border border-white/15 bg-[#060608] p-2 shadow-[0_40px_90px_-30px_rgba(139,61,255,0.7)]">
        <div className="overflow-hidden rounded-[1.8rem] bg-[#0d0a12]">
          <div className="h-32" style={{ background: "radial-gradient(circle at 30% 30%, #f9a8d4, transparent 55%), radial-gradient(circle at 70% 60%, #b66dff, transparent 55%), #2a1640" }} />
          <div className="space-y-2 p-4">
            {state === "paid" && (
              <p className="lp-pop-in flex items-center gap-1.5 rounded-lg border border-[#2dd4a7]/40 bg-[#2dd4a7]/10 px-2 py-1.5 text-[11px] font-semibold text-[#5ef0c6]">
                <CheckIcon className="h-3.5 w-3.5" /> {t("Payment received")}
              </p>
            )}
            <p className="text-[10px] text-[#a59bb3]">Kasia Draws</p>
            <p className="text-sm font-semibold text-white">{t("Sticker pack")}</p>
            <p className="text-lg font-semibold text-white">{t.money(49, "PLN")}</p>
            <button
              type="button"
              onClick={buy}
              disabled={state !== "idle"}
              className={`flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#611aa8] py-2 text-[12px] font-semibold text-white hover:bg-[#7a2bcc] disabled:cursor-default ${button}`}
            >
              {state === "busy" ? <Spinner className="h-3.5 w-3.5" /> : null}
              {state === "paid" ? t("Paid") : t("Buy now")}
            </button>
          </div>
        </div>
      </div>
      <div className="hidden w-44 space-y-3 sm:block">
        <div className="lp-float p-3">
          <p className="text-[10px] uppercase tracking-wider text-white/40">{t("Link")}</p>
          <p className="mt-1 break-all font-mono text-[11px] text-white/80">quickpay.kotelek.dev/p/sticker-pack</p>
        </div>
        <div className="lp-float p-3">
          <FakeQr seed={3} className="w-full" />
          <p className="mt-2 text-center text-[10px] text-white/45">{t("QR code as a PNG")}</p>
        </div>
      </div>
    </div>
  );
}

function SubsVisual({ t }) {
  const [yearly, setYearly] = useState(false);
  const date = t.date(yearly ? "2027-12-19T12:00:00Z" : "2027-01-19T12:00:00Z", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  return (
    <div className="w-full max-w-md">
      <div className="lp-discord rounded-2xl p-4 shadow-[0_40px_90px_-30px_rgba(0,0,0,0.9)]">
        <p className="mb-3 flex items-center gap-1.5 pl-11 text-[12px] text-[#949ba4]">
          <span className="font-semibold text-[#dbdee1]">mira</span> {t("used")} <span className="rounded bg-[#5865f2]/30 px-1 text-[#c9cdfb]">/subscriptions</span>
        </p>
        <div className="flex gap-3">
          <BotAvatar className="h-8 w-8" />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-[13px] font-semibold text-white">
              quickpay <AppTag />
            </p>
            <div className="lp-dc-card mt-1.5 p-3">
              <p className="text-[14px] font-semibold text-white">{t("Your subscriptions")}</p>
              <div className="mt-2.5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-white">{t("VIP membership")}</p>
                  <p key={String(yearly)} className="lp-pop-in text-[11px] text-[#949ba4]">
                    {yearly ? t("{price} a year", { price: t.money(49.9, "USD") }) : t("{price} a month", { price: t.money(4.99, "USD") })} ·{" "}
                    {t("Next payment on {date}", { date })}
                  </p>
                </div>
                <StatusPill tone="green">{t("subscription::Active")}</StatusPill>
              </div>
              <span className="mt-3 inline-flex rounded-[4px] bg-[#4e5058] px-3 py-1.5 text-[12px] font-medium text-white">{t("Manage subscription")}</span>
            </div>
          </div>
        </div>
      </div>
      <div className="mt-4 flex items-center justify-center gap-1 rounded-full border border-white/10 bg-white/[0.03] p-1 text-[12px] font-semibold" role="group" aria-label={t("Billing period")}>
        {[
          [false, t("Monthly")],
          [true, t("Yearly")],
        ].map(([value, label]) => (
          <button
            key={label}
            type="button"
            aria-pressed={yearly === value}
            onClick={() => setYearly(value)}
            className={`flex-1 rounded-full px-4 py-1.5 ${yearly === value ? "bg-white/10 text-white" : "text-white/50 hover:text-white"} ${button}`}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

function AffiliatesVisual({ t }) {
  const run = useSequence();
  const [paid, setPaid] = useState(false);
  const rows = [
    { name: "Alex", code: "ALEX", rate: "10%", sales: 14, owed: 18.4 },
    { name: "Maja", code: "MAJA", rate: "15%", sales: 9, owed: 23.9 },
  ];
  const markPaid = () => {
    setPaid(true);
    run([[3500, () => setPaid(false)]]);
  };
  return (
    <div className="qp-dash w-full max-w-md overflow-hidden rounded-2xl border border-white/[0.08] shadow-[0_40px_90px_-30px_rgba(0,0,0,0.9)]">
      <div className="flex items-end justify-between gap-3 border-b border-white/[0.06] p-4">
        <div>
          <p className="qp-label">{t("OWED NOW")}</p>
          <p key={String(paid)} className="lp-pop-in mt-1 text-2xl font-semibold tabular-nums text-white">{t.money(paid ? 0 : 42.3, "EUR")}</p>
        </div>
        <button
          type="button"
          onClick={markPaid}
          disabled={paid}
          className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12px] font-semibold ${paid ? "bg-emerald-500/15 text-emerald-300" : "bg-[#7c3aed] text-white hover:bg-[#8b4cf5]"} ${button}`}
        >
          {paid && <CheckIcon className="h-3.5 w-3.5" />}
          {paid ? t("Marked as paid") : t("Mark as paid")}
        </button>
      </div>
      <ul>
        {rows.map((row) => (
          <li key={row.code} className="flex items-center justify-between gap-3 border-b border-white/[0.04] px-4 py-3 last:border-0">
            <span className="min-w-0">
              <span className="block text-[13px] font-medium text-white">{row.name}</span>
              <span className="block font-mono text-[11px] text-white/40">pixelforge.dev/?ref={row.code}</span>
            </span>
            <span className="text-right text-[12px]">
              <span className="block tabular-nums text-white/80">{t.money(paid ? 0 : row.owed, "EUR")}</span>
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
  const amounts = [10, 20, 50];
  const [pick, setPick] = useState(1);
  const [sent, setSent] = useState(null);
  const send = () => setSent((previous) => ({ amount: amounts[pick], id: (previous?.id ?? 0) + 1 }));
  return (
    <div className="w-full max-w-md space-y-3">
      <div className="rounded-2xl border border-[#2a2233] bg-[#0d0a12] p-4">
        <p className="text-[13px] font-semibold text-white">{t("Support {name}", { name: "Mira" })}</p>
        <div role="group" aria-label={t("Choose an amount")} className="mt-3 grid grid-cols-3 gap-2">
          {amounts.map((value, index) => (
            <button
              key={value}
              type="button"
              aria-pressed={pick === index}
              onClick={() => setPick(index)}
              className={`rounded-lg border py-2 text-center text-[13px] font-semibold ${pick === index ? "border-[#b66dff]/70 bg-[#b66dff]/15 text-white" : "border-[#2a2233] text-white/70 hover:border-[#b66dff]/40"} ${button}`}
            >
              {t.money(value, "PLN")}
            </button>
          ))}
        </div>
        <MockField className="mt-2.5">Alex</MockField>
        <MockField className="mt-2">{t("Great stream, thank you!")}</MockField>
        <button type="button" onClick={send} className={`mt-3 flex h-10 w-full items-center justify-center rounded-lg bg-[#611aa8] text-[13px] font-semibold text-white hover:bg-[#7a2bcc] ${button}`}>
          {t("Send {amount}", { amount: t.money(amounts[pick], "PLN") })}
        </button>
      </div>
      <div className="h-[4.25rem]" aria-live="polite">
        {sent && (
          <div key={sent.id} className="lp-pop-in flex items-center gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#b66dff] to-[#611aa8] text-[13px] font-bold text-white">A</span>
            <span className="min-w-0 text-[13px]">
              <span className="block font-semibold text-white">{t("{name} tipped {amount}", { name: "Alex", amount: t.money(sent.amount, "PLN") })}</span>
              <span className="block truncate text-white/50">{t("Great stream, thank you!")}</span>
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

function GoalsVisual({ t }) {
  const target = 2000;
  const [raised, setRaised] = useState(1240);
  const [last, setLast] = useState(null);
  const percent = Math.min(100, Math.round((raised / target) * 100));
  const tip = (value) => {
    setRaised((current) => (current + value > target ? 1240 : current + value));
    setLast((previous) => ({ value, id: (previous?.id ?? 0) + 1 }));
  };
  return (
    <div className="w-full max-w-md space-y-3">
      <div className="lp-float p-4">
        <div className="flex items-baseline justify-between">
          <p className="text-[13px] font-semibold text-white">{t("New stream PC")}</p>
          <p className="text-[12px] tabular-nums text-white/50">{percent}%</p>
        </div>
        <div className="mt-2.5 h-2.5 overflow-hidden rounded-full bg-white/[0.06]">
          <div className="h-full rounded-full bg-gradient-to-r from-[#611aa8] via-[#b66dff] to-[#e3cfff] transition-[width] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)]" style={{ width: `${percent}%` }} />
        </div>
        <p className="mt-2 text-[12px] tabular-nums text-white/50">
          {t("{raised} of {target}", { raised: t.money(raised, "PLN"), target: t.money(target, "PLN") })}
        </p>
      </div>
      <div className="rounded-2xl border border-[#2a2233] bg-[#0d0a12] p-4">
        <p className="text-[12px] text-[#a59bb3]">{t("Choose an amount")}</p>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {[10, 20, 50].map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => tip(value)}
              className={`rounded-lg border border-[#2a2233] py-2 text-center text-[13px] font-semibold text-white/80 hover:border-[#b66dff]/60 hover:bg-[#b66dff]/10 hover:text-white ${button}`}
            >
              {t.money(value, "PLN")}
            </button>
          ))}
        </div>
        <p className="mt-3 h-5 text-[12px] text-[#5ef0c6]" aria-live="polite">
          {last && (
            <span key={last.id} className="lp-pop-in inline-flex items-center gap-1.5">
              <CheckIcon className="h-3.5 w-3.5" /> {t("{amount} added to the goal", { amount: t.money(last.value, "PLN") })}
            </span>
          )}
        </p>
      </div>
    </div>
  );
}

function ObsVisual({ t }) {
  const [alert, setAlert] = useState(0);
  return (
    <div className="w-full max-w-lg">
      <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-white/10 shadow-[0_40px_90px_-30px_rgba(0,0,0,0.9)]" style={{ background: "radial-gradient(ellipse at 20% 80%, #1d3b2a, transparent 60%), radial-gradient(ellipse at 80% 20%, #2a1a4a, transparent 60%), #0a0d12" }}>
        <div className="absolute left-3 top-3 flex items-center gap-1.5 rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
          <span className="h-1.5 w-1.5 rounded-full bg-white" /> LIVE
        </div>
        <div key={alert} className="lp-pop-in absolute left-1/2 top-[16%] w-[62%] -translate-x-1/2 overflow-hidden rounded-xl border border-[#b66dff]/40 bg-[#0d0a12]/90 p-3 text-center shadow-[0_20px_60px_-20px_rgba(182,109,255,0.7)]">
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#c99bff]">{t("New tip")}</p>
          <p className="mt-1 text-sm font-semibold text-white">
            Kasia · <span className="text-[#c99bff]">{t.money(20, "PLN")}</span>
          </p>
          <p className="mt-0.5 text-[11px] text-white/60">{t("gg, great stream!")}</p>
        </div>
        <div className="absolute inset-x-[8%] bottom-[9%] rounded-lg bg-black/75 p-2">
          <div className="flex justify-between text-[10px] text-white/70">
            <span>{t("New stream PC")}</span>
            <span className="tabular-nums">62%</span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
            <div className="h-full w-[62%] rounded-full bg-[#b66dff]" />
          </div>
        </div>
      </div>
      <div className="mt-4 flex justify-center">
        <button type="button" onClick={() => setAlert((value) => value + 1)} className={`lp-btn lp-btn-ghost lp-btn-sm`}>
          {t("Send test alert")}
        </button>
      </div>
    </div>
  );
}

function CodesVisual({ t }) {
  const [applied, setApplied] = useState(false);
  const base = 24;
  return (
    <div className="w-full max-w-sm overflow-hidden rounded-2xl border border-[#2a2233] bg-[#0d0a12] shadow-[0_40px_90px_-30px_rgba(0,0,0,0.9)]">
      <div className="flex items-center gap-2.5 border-b border-[#2a2233] px-4 py-3">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-[#b66dff] to-[#611aa8] text-[11px] font-bold text-white">P</span>
        <span className="text-sm font-semibold text-white">Pixelforge</span>
      </div>
      <div className="space-y-3 p-4">
        <div className="flex items-baseline justify-between">
          <p className="text-sm font-semibold text-white">{t("Pro license")}</p>
          <p className="text-right">
            {applied && <span className="mr-2 text-[11px] text-[#a59bb3] line-through">{t.money(base, "EUR")}</span>}
            <span key={String(applied)} className="lp-pop-in inline-block text-lg font-semibold tabular-nums text-white">{t.money(applied ? base * 0.8 : base, "EUR")}</span>
          </p>
        </div>
        <div className="flex gap-2">
          <span className="flex-1 rounded-lg border border-[#2a2233] bg-[#17121f] px-3 py-2 font-mono text-[12px] text-white">SUMMER20</span>
          <button
            type="button"
            onClick={() => setApplied((value) => !value)}
            aria-pressed={applied}
            className={`rounded-lg px-3 text-[12px] font-semibold ring-1 ${applied ? "bg-[#2dd4a7]/10 text-[#5ef0c6] ring-[#2dd4a7]/40" : "bg-[#17121f] text-white ring-[#2a2233] hover:ring-[#b66dff]/50"} ${button}`}
          >
            {applied ? t("Remove") : t("Apply")}
          </button>
        </div>
        <p className="h-4 text-[12px] font-medium text-[#5ef0c6]">{applied && t("{code} applied", { code: "SUMMER20" })}</p>
        <div className="grid grid-cols-3 gap-2 border-t border-[#2a2233] pt-3 text-center text-[11px]">
          <div>
            <p className="font-semibold text-white">20%</p>
            <p className="text-[#a59bb3]">{t("off")}</p>
          </div>
          <div>
            <p className="font-semibold text-white">{t.date("2027-08-31T12:00:00Z", { day: "numeric", month: "short", timeZone: "UTC" })}</p>
            <p className="text-[#a59bb3]">{t("expires")}</p>
          </div>
          <div>
            <p className="font-semibold tabular-nums text-white">37 / 100</p>
            <p className="text-[#a59bb3]">{t("uses")}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

const VISUALS = { pages: PagesVisual, subs: SubsVisual, affiliates: AffiliatesVisual, tips: TipsVisual, goals: GoalsVisual, obs: ObsVisual, codes: CodesVisual };

// Wide screens with motion: the list and the demo stay pinned while the page scrolls, and the scroll position
// picks the feature. Everywhere else (phones, reduced motion) the same markup is a plain set of tabs.
const PINNED = "(min-width: 1024px) and (prefers-reduced-motion: no-preference)";
// Scroll distance per feature while pinned, in viewport heights.
const STEP_VH = 48;
// How far past a boundary the scroll must go before the feature changes, as a share of one step, so a page resting
// on a boundary does not flicker between two features.
const HYSTERESIS = 0.12;

export default function EarnExplorer() {
  const t = useT();
  const id = useId();
  const trackRef = useRef(null);
  const railRef = useRef(null);
  // The step the scroll last chose, read by the scroll handler without waiting for a render.
  const scrollStep = useRef(0);
  const [pinned, setPinned] = useState(false);
  // The feature on stage and the one fading out under it, kept by id so the outgoing demo is not remounted.
  const [view, setView] = useState({ current: "pages", previous: null, direction: 1 });
  const index = TABS.findIndex((tab) => tab.id === view.current);
  const current = TABS[index];

  const select = (next) =>
    setView((state) => {
      if (state.current === next) return state;
      const from = TABS.findIndex((tab) => tab.id === state.current);
      const to = TABS.findIndex((tab) => tab.id === next);
      return { current: next, previous: state.current, direction: to > from ? 1 : -1 };
    });
  const settle = (tabId) => setView((state) => (state.previous === tabId ? { ...state, previous: null } : state));

  // Not pinned (phones, tablets): the features play by themselves once, one after another, while the demo is on
  // screen. The progress bar's own CSS animation paces it, so pausing off screen is animation-play-state and there
  // are no timers. Any tap or swipe hands control to the reader for good. Reduced motion never starts it.
  const [auto, setAuto] = useState(true);
  const [stageRef, stageInView] = useInView({ threshold: 0.5 });
  const tablistRef = useRef(null);
  const touch = useRef(null);
  const advance = () => {
    if (index < TABS.length - 1) select(TABS[index + 1].id);
    else setAuto(false);
  };

  // Keep the selected chip in sight in the scrolling row.
  const currentId = view.current;
  useEffect(() => {
    const list = tablistRef.current;
    if (!list || window.matchMedia(PINNED).matches || list.scrollWidth <= list.clientWidth) return;
    const tab = list.querySelector('[aria-selected="true"]');
    if (!tab) return;
    const left = Math.max(0, tab.offsetLeft - (list.clientWidth - tab.offsetWidth) / 2);
    list.scrollTo({ left, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [currentId]);

  const onTouchStart = (event) => {
    const point = event.touches[0];
    touch.current = { x: point.clientX, y: point.clientY };
  };
  const onTouchEnd = (event) => {
    const start = touch.current;
    touch.current = null;
    if (!start || window.matchMedia(PINNED).matches) return;
    const point = event.changedTouches[0];
    const dx = point.clientX - start.x;
    const dy = point.clientY - start.y;
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    setAuto(false);
    select(TABS[(index + (dx < 0 ? 1 : -1) + TABS.length) % TABS.length].id);
  };

  // One rect read per animation frame, only while the track is near the screen; React updates only on a new step.
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const media = window.matchMedia(PINNED);
    let frame = 0;
    let near = false;
    const sync = () => setPinned(media.matches);
    sync();
    const measure = () => {
      frame = 0;
      if (!media.matches) return;
      const box = track.getBoundingClientRect();
      const span = box.height - window.innerHeight;
      if (span <= 0) return;
      const progress = Math.min(1, Math.max(0, -box.top / span));
      railRef.current?.style.setProperty("--progress", String(progress));
      const position = progress * TABS.length;
      const now = scrollStep.current;
      if (position < now - HYSTERESIS || position > now + 1 + HYSTERESIS) {
        scrollStep.current = Math.min(TABS.length - 1, Math.floor(position));
        select(TABS[scrollStep.current].id);
      }
    };
    const queue = () => {
      if (near && !frame) frame = window.requestAnimationFrame(measure);
    };
    const observer = new IntersectionObserver(([entry]) => {
      near = entry.isIntersecting;
      queue();
    }, { rootMargin: "50% 0px" });
    observer.observe(track);
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    media.addEventListener("change", queue);
    media.addEventListener("change", sync);
    return () => {
      media.removeEventListener("change", sync);
      observer.disconnect();
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
      media.removeEventListener("change", queue);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  // Pinned, a label scrolls the page to its feature and the scroll picks it; otherwise it switches directly.
  const choose = (next) => {
    const track = trackRef.current;
    if (track && window.matchMedia(PINNED).matches) {
      const step = TABS.findIndex((tab) => tab.id === next);
      const top = track.getBoundingClientRect().top + window.scrollY;
      const span = track.offsetHeight - window.innerHeight;
      window.scrollTo({ top: top + ((step + 0.5) / TABS.length) * span, behavior: "smooth" });
      return;
    }
    setAuto(false);
    select(next);
  };
  const onKeyDown = (event) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = TABS[(index + step + TABS.length) % TABS.length];
    choose(next.id);
    document.getElementById(`${id}-tab-${next.id}`)?.focus({ preventScroll: true });
  };

  const layers = [view.previous, view.current].filter(Boolean);

  return (
    <div ref={trackRef} className="relative lg:motion-safe:h-[var(--track)]" style={{ "--track": `calc(${TABS.length * STEP_VH}vh + 100vh)` }}>
      <div className="lg:motion-safe:sticky lg:motion-safe:top-0 lg:motion-safe:flex lg:motion-safe:h-screen lg:motion-safe:items-center lg:motion-safe:pt-14">
        <div className="grid w-full items-center gap-8 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
          <div className="min-w-0">
            <div
              ref={tablistRef}
              role="tablist"
              aria-label={t("More ways to earn")}
              aria-orientation="vertical"
              onKeyDown={onKeyDown}
              className="relative -mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-col lg:gap-0 lg:overflow-visible lg:px-0 lg:pl-7"
            >
              <span ref={railRef} className="lp-rail hidden lg:block" aria-hidden="true" style={{ "--step": index, "--steps": TABS.length }}>
                <span className="lp-rail-fill" />
                <span className="lp-rail-dot" />
              </span>
              {TABS.map((tab) => {
                const selected = tab.id === view.current;
                return (
                  <button
                    key={tab.id}
                    id={`${id}-tab-${tab.id}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls={`${id}-panel`}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => choose(tab.id)}
                    data-on={selected}
                    className="lp-feature-tab shrink-0 rounded-full border px-4 py-2 text-left text-sm font-semibold lg:flex lg:h-[3.4rem] lg:items-center lg:rounded-lg lg:border-0 lg:px-0 lg:py-0 lg:text-[2.15rem] lg:leading-none lg:tracking-[-0.04em]"
                  >
                    {t(tab.label)}
                    {/* Wide screens: a beam from the chosen feature to its demo, so the two read as one. */}
                    <span className="lp-tab-beam hidden lg:block" aria-hidden="true" />
                  </button>
                );
              })}
            </div>
            {/* Where the tour is, one segment per feature. Not pinned, the current one fills while it plays; pinned, the
                scroll fills them. */}
            <div className="mt-4 flex items-center gap-3 lg:mt-8 lg:pl-7" aria-hidden="true">
              <div className="flex flex-1 gap-1">
                {TABS.map((tab, step) => (
                  <span key={tab.id} className="lp-earn-seg h-[3px] flex-1 overflow-hidden rounded-full bg-white/10">
                    <span
                      data-state={step < index ? "done" : step === index ? (auto && !pinned ? "run" : "done") : "todo"}
                      data-paused={!stageInView || undefined}
                      onAnimationEnd={(event) => event.target === event.currentTarget && advance()}
                      className="block h-full w-full origin-left rounded-full bg-gradient-to-r from-[#b66dff] to-[#e3cfff]"
                    />
                  </span>
                ))}
              </div>
              <span className="font-mono text-[11px] tabular-nums text-white/40">
                {String(index + 1).padStart(2, "0")} / {String(TABS.length).padStart(2, "0")}
              </span>
            </div>
          </div>

          <div
            ref={stageRef}
            onTouchStart={onTouchStart}
            onTouchEnd={onTouchEnd}
            id={`${id}-panel`}
            role="tabpanel"
            aria-labelledby={`${id}-tab-${view.current}`}
            className="lp-stage-card lp-reveal-scale relative overflow-hidden rounded-[2rem]"
          >
            <div className="lp-noise" aria-hidden="true" />
            <div className="relative grid min-h-[440px] place-items-center px-5 py-10 sm:min-h-[480px] sm:px-10 lg:min-h-[min(31rem,62vh)]">
              {layers.map((tabId) => {
                const Visual = VISUALS[tabId];
                const leaving = tabId !== view.current;
                return (
                  <div
                    key={tabId}
                    aria-hidden={leaving || undefined}
                    inert={leaving || undefined}
                    data-leaving={leaving}
                    onAnimationEnd={(event) => leaving && event.target === event.currentTarget && settle(tabId)}
                    className={`lp-xfade col-start-1 row-start-1 flex w-full justify-center ${leaving ? "motion-reduce:hidden" : ""}`}
                    // The sign follows the travel: scrolling or stepping on, the new demo rises from below and the
                    // old one leaves upwards; going back, the other way. Each passes through a short blur.
                    style={{ "--dy": `${view.direction * 22}px` }}
                  >
                    <Visual t={t} />
                  </div>
                );
              })}
            </div>
            <div className="relative flex flex-col gap-3 border-t border-white/[0.06] px-6 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-8">
              {/* The texts run one to three lines (three only below 1280px), so the line count is reserved and the
                  card keeps its height as the tour or the scroll moves between features. */}
              <p key={view.current} className="lp-xfade min-h-[3lh] max-w-md text-[15px] leading-snug text-white/65 xl:min-h-[2lh]" style={{ "--dy": `${view.direction * 6}px` }}>
                {t(current.text)}
              </p>
              <Link href={`/docs#${current.doc}`} className="lp-link shrink-0 text-sm">
                {t("Read how it works")} <ArrowIcon />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
