"use client";

import { useId, useState } from "react";

import { useT } from "@/components/i18n/I18nProvider";
import { msg } from "@/lib/i18n";
import DiscordDemo from "@/components/home/DiscordDemo";
import WebsiteDemo from "@/components/home/WebsiteDemo";
import ProductPageDemo from "@/components/home/ShowcaseProductPage";
import { useSequence, useThumb } from "@/components/home/hooks";
import { ChannelIcon } from "@/components/home/ui";

// The three places a buyer pays, each a demo that runs a whole sale in the browser. Nothing calls a payment API.
const TABS = [
  { id: "discord", label: msg("Discord"), Demo: DiscordDemo },
  { id: "website", label: msg("Website"), Demo: WebsiteDemo },
  { id: "page", label: msg("Product page"), Demo: ProductPageDemo },
];

// How long the outgoing demo stays on stage while it slides out, matching lpShowcaseOut below.
const OUT_MS = 320;

// The switch between demos: the new one slides in from the side of the tab that was picked, blurred as if in
// motion, and settles sharp; the old one slides out the other way. Reduced motion swaps them at once.
const STYLES = `
.lp-sc-in { animation: lpShowcaseIn 0.62s var(--lp-ease, ease) both; }
.lp-sc-out { pointer-events: none; animation: lpShowcaseOut 0.32s cubic-bezier(0.4, 0, 1, 1) both; }
@keyframes lpShowcaseIn {
  0% { opacity: 0; transform: translate3d(calc(var(--dir, 1) * 56px), 0, 0) scale(0.985); filter: blur(10px); }
  45% { filter: blur(1.5px); }
  100% { opacity: 1; transform: none; filter: none; }
}
@keyframes lpShowcaseOut {
  from { opacity: 1; transform: none; filter: none; }
  to { opacity: 0; transform: translate3d(calc(var(--dir, 1) * -40px), 0, 0) scale(0.985); filter: blur(8px); }
}
@media (prefers-reduced-motion: reduce) {
  .lp-sc-in { animation: none; }
  .lp-sc-out { display: none; }
}
`;

export default function ProductShowcase() {
  const t = useT();
  const id = useId();
  const run = useSequence();
  // The demo on stage and the one sliding out under it. Both sit in the same grid cell, so the swap never adds height.
  // moved: whether the reader has switched yet. The first demo is server-rendered in place and does not slide in.
  const [view, setView] = useState({ current: "discord", previous: null, direction: 1, moved: false });
  const [thumbRef, box] = useThumb(view.current);
  const index = TABS.findIndex((tab) => tab.id === view.current);

  const select = (next) => {
    if (next === view.current) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const from = TABS.findIndex((tab) => tab.id === view.current);
    const to = TABS.findIndex((tab) => tab.id === next);
    setView({ current: next, previous: reduced ? null : view.current, direction: to > from ? 1 : -1, moved: true });
    // A timer, not animationend: the demos run animations of their own, and a hidden tab may never fire one.
    run(reduced ? [] : [[OUT_MS, () => setView((state) => ({ ...state, previous: null }))]]);
  };

  const onKeyDown = (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    const edge = { Home: 0, End: TABS.length - 1 }[event.key];
    if (step === undefined && edge === undefined) return;
    event.preventDefault();
    const next = TABS[edge ?? (index + step + TABS.length) % TABS.length];
    select(next.id);
    document.getElementById(`${id}-tab-${next.id}`)?.focus();
  };

  const layers = [view.previous, view.current].filter(Boolean);

  return (
    <div>
      <style dangerouslySetInnerHTML={{ __html: STYLES }} />
      <div className="flex justify-center">
        <div ref={thumbRef} role="tablist" aria-label={t("Choose a demo")} onKeyDown={onKeyDown} className="lp-seg max-sm:flex max-sm:w-full">
          {box && <span className="lp-seg-thumb" style={{ width: box.w, transform: `translateX(${box.x}px)` }} aria-hidden="true" />}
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
                onClick={() => select(tab.id)}
                className={`lp-seg-btn max-sm:flex-1 max-sm:justify-center max-sm:px-2 ${!box && selected ? "bg-white/10" : ""}`}
              >
                <ChannelIcon kind={tab.id} className="hidden h-3.5 w-3.5 sm:inline-flex" />
                {t(tab.label)}
              </button>
            );
          })}
        </div>
      </div>

      <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${view.current}`} className="relative mt-8 sm:mt-10">
        <div className="pointer-events-none absolute inset-x-[10%] top-[10%] h-[70%] rounded-full bg-[#8b3dff]/20 blur-[120px]" aria-hidden="true" />
        <div className="relative grid">
          {layers.map((tabId) => {
            const { Demo } = TABS.find((tab) => tab.id === tabId);
            const leaving = tabId !== view.current;
            return (
              <div
                key={tabId}
                aria-hidden={leaving || undefined}
                inert={leaving || undefined}
                className={`col-start-1 row-start-1 min-w-0 ${leaving ? "lp-sc-out" : view.moved ? "lp-sc-in" : ""}`}
                style={{ "--dir": view.direction }}
              >
                <Demo />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
