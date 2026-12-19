"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";

import { useT } from "@/components/i18n/I18nProvider";
import { msg } from "@/lib/i18n";
import { ArrowIcon, CheckIcon, LockIcon } from "@/components/home/ui";

// The quickshop demo catalog (Blockhaven Network), with its item art. Prices in USD, as in the demo store.
const CATEGORIES = [
  { id: "all", name: msg("All items") },
  { id: "ranks", name: msg("Ranks") },
  { id: "keys", name: msg("Crate keys") },
  { id: "cosmetics", name: msg("Cosmetics") },
];

const PRODUCTS = [
  { id: "vip", name: msg("VIP rank"), price: 4.99, category: "ranks", art: "/home/quickshop/vip-rank.png" },
  { id: "mvp", name: msg("MVP rank"), price: 9.99, category: "ranks", art: "/home/quickshop/mvp-rank.png" },
  { id: "legend", name: msg("Legend rank"), price: 19.99, category: "ranks", art: "/home/quickshop/legend-rank.png" },
  { id: "vote", name: msg("Vote key x5"), price: 1.49, category: "keys", art: "/home/quickshop/vote-key.png" },
  { id: "epic", name: msg("Epic key"), price: 2.99, category: "keys", art: "/home/quickshop/epic-key.png" },
  { id: "trail", name: msg("Particle trail"), price: 3.49, category: "cosmetics", art: "/home/quickshop/particle-trail.png" },
];

function Storefront({ t }) {
  const [category, setCategory] = useState("all");
  // id -> quantity, like the store's own cart.
  const [cart, setCart] = useState({});
  const [open, setOpen] = useState(false);
  const [last, setLast] = useState(null);
  const shown = PRODUCTS.filter((item) => category === "all" || item.category === category);
  const lines = PRODUCTS.filter((item) => cart[item.id] > 0).map((item) => ({ ...item, qty: cart[item.id] }));
  const count = lines.reduce((sum, line) => sum + line.qty, 0);
  const total = lines.reduce((sum, line) => sum + line.qty * line.price, 0);

  const change = (id, by) => setCart((items) => ({ ...items, [id]: Math.max(0, (items[id] ?? 0) + by) }));
  const add = (id) => {
    change(id, 1);
    setLast((previous) => ({ id, n: (previous?.n ?? 0) + 1 }));
  };

  return (
    <div className="relative overflow-hidden bg-[#0b1518] text-[#e7f5f0]">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-72" style={{ background: "radial-gradient(60% 100% at 50% 0%, rgb(45 212 167 / 0.35), transparent 70%), repeating-linear-gradient(90deg, rgb(255 255 255 / 0.04) 0 2px, transparent 2px 7px)" }} aria-hidden="true" />
      <div className="relative flex items-center justify-between px-5 pt-4 sm:px-8">
        <span className="rounded-lg border border-white/15 bg-black/40 px-2 py-1 text-[11px] font-black tracking-tight">
          <span className="text-[#a855f7]">Q</span>Shop
        </span>
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls="qs-cart"
          className="flex items-center gap-2 rounded-full border border-white/15 bg-black/30 px-3 py-1.5 text-[12px] font-semibold transition-colors hover:border-white/30"
        >
          {t("Cart")}
          <span key={last?.n ?? 0} className="lp-bump flex h-5 min-w-5 items-center justify-center rounded-full bg-[#2dd4a7] px-1.5 text-[11px] tabular-nums text-[#06231a]">
            {count}
          </span>
        </button>
      </div>
      <div className="relative px-5 pb-6 pt-7 text-center sm:px-8 sm:pt-9">
        <p className="text-4xl font-semibold tracking-[-0.04em] sm:text-6xl">Blockhaven Network</p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2 text-[12px]">
          <span className="flex items-center gap-1.5 rounded-full border border-white/15 px-3 py-1.5">
            <span className="h-2 w-2 rounded-full bg-[#34d399]" />
            <span className="font-semibold tabular-nums">128</span> <span className="text-white/60">{t("players online")}</span>
          </span>
          <span className="rounded-full border border-white/15 px-3 py-1.5 font-mono">play.example.net</span>
        </div>
      </div>

      <div className="relative px-5 pb-6 sm:px-8 sm:pb-8">
        <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0" role="group" aria-label={t("Categories")}>
          {CATEGORIES.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={category === item.id}
              onClick={() => setCategory(item.id)}
              className={`shrink-0 rounded-full border px-4 py-2 text-[13px] font-semibold transition-colors ${
                category === item.id ? "border-[#34d399] bg-[#34d399] text-[#06231a]" : "border-white/15 text-white/70 hover:border-white/30 hover:text-white"
              }`}
            >
              {t(item.name)}
            </button>
          ))}
        </div>
        <ul key={category} className="lp-xfade mt-5 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3" style={{ "--dy": "10px" }}>
          {shown.map((item, position) => {
            const added = last?.id === item.id;
            return (
              // Phones show the first four of the full list; the categories still reach every product.
              <li key={item.id} className={`lp-qs-card group overflow-hidden rounded-2xl border border-white/10 bg-[#10201f] ${category === "all" && position >= 4 ? "max-sm:hidden" : ""}`}>
                <div className="relative flex h-24 items-center justify-center overflow-hidden sm:h-32" style={{ background: "radial-gradient(70% 90% at 50% 100%, rgb(45 212 167 / 0.22), transparent 70%)" }}>
                  <Image src={item.art} alt="" width={240} height={150} className="lp-pixel h-full w-auto object-contain transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-105" aria-hidden="true" />
                </div>
                <div className="p-3 sm:p-4">
                  <p className="text-[13px] font-semibold leading-snug sm:text-sm">{t(item.name)}</p>
                  <p className="mt-0.5 text-base font-bold tabular-nums text-[#5eead4] sm:text-lg">{t.money(item.price, "USD")}</p>
                  <button
                    type="button"
                    onClick={() => add(item.id)}
                    className={`mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-full py-2 text-[12px] font-bold transition-[background-color,transform] duration-200 active:scale-[0.97] sm:text-[13px] ${
                      added ? "bg-[#5eead4] text-[#06231a]" : "bg-[#2dd4a7] text-[#06231a] hover:bg-[#5eead4]"
                    }`}
                  >
                    {added && <CheckIcon key={last.n} className="lp-pop-in h-3.5 w-3.5" />}
                    {added ? t("Added") : t("Add to cart")}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {open && (
        <div id="qs-cart" className="lp-xfade absolute right-3 top-14 z-10 w-[min(19rem,calc(100%-1.5rem))] rounded-2xl border border-white/10 bg-[#0e1c1d] p-4 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.9)] sm:right-6" style={{ "--dy": "-8px" }}>
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold">{t("Cart")}</p>
            <button type="button" onClick={() => setOpen(false)} className="rounded-md px-1.5 text-white/50 hover:text-white" aria-label={t("Close")}>
              <span aria-hidden="true">&times;</span>
            </button>
          </div>
          {lines.length === 0 ? (
            <p className="mt-3 text-[13px] text-white/50">{t("Your cart is empty")}</p>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {lines.map((line) => (
                <li key={line.id} className="flex items-center gap-3 text-[13px]">
                  <span className="min-w-0 flex-1 truncate">{t(line.name)}</span>
                  <span className="flex items-center gap-1 rounded-full border border-white/10">
                    <button type="button" onClick={() => change(line.id, -1)} className="h-6 w-6 rounded-full text-white/60 hover:text-white" aria-label={t("Remove one {item}", { item: t(line.name) })}>
                      -
                    </button>
                    <span className="w-4 text-center tabular-nums">{line.qty}</span>
                    <button type="button" onClick={() => change(line.id, 1)} className="h-6 w-6 rounded-full text-white/60 hover:text-white" aria-label={t("Add one {item}", { item: t(line.name) })}>
                      +
                    </button>
                  </span>
                  <span className="w-16 text-right tabular-nums text-[#5eead4]">{t.money(line.qty * line.price, "USD")}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3 text-sm font-semibold">
            <span>{t("Total")}</span>
            <span className="tabular-nums">{t.money(total, "USD")}</span>
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-white/45">{t("In the live store, checkout opens on Stripe and the payment runs through quickpay.")}</p>
        </div>
      )}
    </div>
  );
}

const STACK = [
  { name: "quickshop", text: msg("Your store"), tone: "text-[#5eead4]" },
  { name: "quickpay", text: msg("Payments"), tone: "text-[#d9c2ff]" },
  { name: "Stripe", text: msg("Your account"), tone: "text-white" },
];

export default function QuickshopShowcase() {
  const t = useT();
  return (
    <div>
      <div className="lp-reveal mx-auto max-w-3xl text-center">
        <p className="lp-eyebrow justify-center !text-[#5eead4] before:!bg-[#5eead4]">{t("Also from quick systems")}</p>
        <h2 className="lp-h2 mt-5">
          <span className="lp-ink block">{t("Running a Minecraft server?")}</span>
          <span className="block bg-gradient-to-r from-[#5eead4] to-[#a7f3d0] bg-clip-text pb-[0.08em] text-transparent">{t("Meet quickshop.")}</span>
        </h2>
        <p className="lp-lead mx-auto mt-5 max-w-xl">{t("A ready-made store for your server, built on quickpay. One plan covers both.")}</p>
        <ol className="mx-auto mt-8 flex w-fit flex-wrap items-center justify-center gap-2 text-[12px]" aria-label={t("How they fit together")}>
          {STACK.map((item, index) => (
            <li key={item.name} className="flex items-center gap-2">
              {index > 0 && <span className="h-px w-6 bg-gradient-to-r from-white/10 to-white/30" aria-hidden="true" />}
              <span className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5">
                <span className={`font-semibold ${item.tone}`}>{item.name}</span> <span className="text-white/45">{t(item.text)}</span>
              </span>
            </li>
          ))}
        </ol>
      </div>

      <div className="lp-reveal-scale relative mx-auto mt-14 max-w-5xl">
        <div className="pointer-events-none absolute -inset-x-16 -bottom-10 top-10 rounded-[50%] bg-[radial-gradient(closest-side,rgb(45_212_167/0.22),transparent)] blur-2xl" aria-hidden="true" />
        <div className="relative overflow-hidden rounded-2xl border border-white/10 shadow-[0_60px_140px_-40px_rgba(0,0,0,0.95)]">
          <div className="flex items-center gap-3 border-b border-white/[0.07] bg-[#081012] px-4 py-2.5">
            {/* The window dots and their balancing spacer give way to the address below 360px. */}
            <span className="flex gap-1.5 max-[359px]:hidden" aria-hidden="true">
              <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
              <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
              <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
            </span>
            <span className="mx-auto flex min-w-0 items-center gap-1.5 rounded-md bg-white/[0.05] px-3 py-1 font-mono text-[11px] text-white/45">
              <LockIcon className="h-3 w-3 shrink-0" /> <span className="truncate">quickshop.kotelek.dev</span>
            </span>
            <span className="w-10 max-[359px]:hidden" aria-hidden="true" />
          </div>
          <Storefront t={t} />
        </div>
      </div>

      <div className="lp-reveal mt-10 flex flex-col items-center gap-4 text-center">
        <Link href="https://quickshop.kotelek.dev" className="lp-btn lp-btn-white lp-btn-lg">
          {t("Explore quickshop")} <ArrowIcon />
        </Link>
        <p className="text-[11px] text-white/35">{t("Interactive preview. Nothing is charged.")}</p>
        <p className="max-w-md text-xs leading-relaxed text-white/30">{t("Not an official Minecraft product. Not approved by or associated with Mojang or Microsoft.")}</p>
      </div>
    </div>
  );
}
