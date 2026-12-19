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

const focus = "outline-none focus-visible:ring-2 focus-visible:ring-[#34d399] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b1518]";

function Storefront({ t }) {
  const [category, setCategory] = useState("all");
  const [cart, setCart] = useState([]);
  const [last, setLast] = useState(null);
  const shown = PRODUCTS.filter((item) => category === "all" || item.category === category);
  const total = cart.reduce((sum, id) => sum + PRODUCTS.find((item) => item.id === id).price, 0);

  const add = (id) => {
    setCart((items) => [...items, id]);
    setLast((previous) => ({ id, at: (previous?.at ?? 0) + 1 }));
  };

  return (
    <div className="relative overflow-hidden bg-[#0b1518] text-[#e7f5f0]">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-72" style={{ background: "radial-gradient(60% 100% at 50% 0%, rgb(45 212 167 / 0.35), transparent 70%), repeating-linear-gradient(90deg, rgb(255 255 255 / 0.04) 0 2px, transparent 2px 7px)" }} aria-hidden="true" />
      <div className="relative flex items-center justify-between px-5 pt-4 sm:px-8">
        <span className="rounded-lg border border-white/15 bg-black/40 px-2 py-1 text-[11px] font-black tracking-tight">
          <span className="text-[#a855f7]">Q</span>Shop
        </span>
        <span className="flex items-center gap-2 rounded-full border border-white/15 bg-black/30 px-3 py-1.5 text-[12px] font-semibold" aria-live="polite">
          {t("Cart")} · <span className="tabular-nums">{cart.length}</span>
          {cart.length > 0 && <span className="tabular-nums text-[#5eead4]">{t.money(total, "USD")}</span>}
        </span>
      </div>
      <div className="relative px-5 pb-6 pt-8 text-center sm:px-8 sm:pt-10">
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
              className={`shrink-0 rounded-full border px-4 py-2 text-[13px] font-semibold transition-colors ${focus} ${
                category === item.id ? "border-[#34d399] bg-[#34d399] text-[#06231a]" : "border-white/15 text-white/70 hover:border-white/30 hover:text-white"
              }`}
            >
              {t(item.name)}
            </button>
          ))}
        </div>
        <ul className="mt-5 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
          {shown.map((item) => {
            const added = last?.id === item.id;
            return (
              <li key={item.id} className="lp-pop-in overflow-hidden rounded-2xl border border-white/10 bg-[#10201f]">
                <div className="relative flex h-24 items-center justify-center overflow-hidden sm:h-32" style={{ background: "radial-gradient(70% 90% at 50% 100%, rgb(45 212 167 / 0.22), transparent 70%)" }}>
                  <Image src={item.art} alt="" width={240} height={150} className="lp-pixel h-full w-auto object-contain" aria-hidden="true" />
                </div>
                <div className="p-3 sm:p-4">
                  <p className="truncate text-[13px] font-semibold sm:text-sm">{t(item.name)}</p>
                  <p className="mt-0.5 text-base font-bold tabular-nums text-[#5eead4] sm:text-lg">{t.money(item.price, "USD")}</p>
                  <button
                    type="button"
                    onClick={() => add(item.id)}
                    className={`mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-full py-2 text-[12px] font-bold transition-colors sm:text-[13px] ${focus} ${
                      added ? "bg-[#5eead4] text-[#06231a]" : "bg-[#2dd4a7] text-[#06231a] hover:bg-[#5eead4]"
                    }`}
                  >
                    {added && <CheckIcon key={last.at} className="lp-pop-in h-3.5 w-3.5" />}
                    {added ? t("Added") : t("Add to cart")}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

export default function QuickshopShowcase() {
  const t = useT();
  return (
    <div className="grid items-center gap-12 lg:grid-cols-[0.75fr_1.25fr] lg:gap-14">
      <div className="lp-reveal">
        <p className="lp-eyebrow !text-[#5eead4] before:!bg-[#5eead4]">{t("Also from quick systems")}</p>
        <h2 className="lp-h2 lp-ink mt-5">{t("Running a Minecraft server?")}</h2>
        <p className="mt-3 text-2xl font-semibold tracking-tight text-[#5eead4] sm:text-3xl">{t("Meet quickshop.")}</p>
        <p className="lp-lead mt-5 max-w-md">{t("A ready-made store for your server, built on quickpay. One plan covers both.")}</p>
        <Link href="https://quickshop.kotelek.dev" className="lp-btn lp-btn-white lp-btn-lg mt-8">
          {t("Explore quickshop")} <ArrowIcon />
        </Link>
        <p className="mt-8 max-w-sm text-xs leading-relaxed text-white/30">
          {t("Not an official Minecraft product. Not approved by or associated with Mojang or Microsoft.")}
        </p>
      </div>

      <div className="lp-reveal-scale relative">
        <div className="pointer-events-none absolute -inset-10 rounded-full bg-[#2dd4a7]/15 blur-[100px]" aria-hidden="true" />
        <div className="relative overflow-hidden rounded-2xl border border-white/10 shadow-[0_60px_140px_-40px_rgba(0,0,0,0.95)]">
          <div className="flex items-center gap-3 border-b border-white/[0.07] bg-[#081012] px-4 py-2.5">
            <span className="flex gap-1.5" aria-hidden="true">
              <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
              <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
              <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
            </span>
            <span className="mx-auto flex min-w-0 items-center gap-1.5 rounded-md bg-white/[0.05] px-3 py-1 font-mono text-[11px] text-white/45">
              <LockIcon className="h-3 w-3 shrink-0" /> <span className="truncate">quickshop.kotelek.dev</span>
            </span>
            <span className="w-10" aria-hidden="true" />
          </div>
          <Storefront t={t} />
        </div>
        <p className="mt-4 text-center text-[11px] text-white/35">{t("Interactive preview. Nothing is charged.")}</p>
      </div>
    </div>
  );
}
