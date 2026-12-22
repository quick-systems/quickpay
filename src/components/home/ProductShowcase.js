"use client";

import { useRef, useState } from "react";

import { useT } from "@/components/i18n/I18nProvider";
import { msg } from "@/lib/i18n";
import DiscordDemo from "@/components/home/DiscordDemo";
import WebsiteDemo from "@/components/home/WebsiteDemo";
import { ChannelIcon, CheckIcon } from "@/components/home/ui";

// The two products side by side, each with what it really does, and each card picks the demo shown under them.
const MODES = [
  {
    id: "discord",
    label: msg("In Discord"),
    title: msg("A shop inside your server."),
    points: [
      msg("Timed or permanent roles"),
      msg("Role subscriptions, monthly or yearly"),
      msg("Unique codes and stock limits"),
      msg("Sale alerts in your channel"),
      msg("Receipts and invoices"),
      msg("Your server's language"),
    ],
  },
  {
    id: "website",
    label: msg("On your website"),
    title: msg("One tag. Checkout on your page."),
    points: [
      msg("WordPress, Wix, Webflow or plain HTML"),
      msg("Product pages with a link and QR code"),
      msg("Tips, goals and OBS overlays"),
      msg("Discount and referral codes"),
      msg("Styled to match your brand"),
      msg("Signed webhooks"),
    ],
  },
];

export default function ProductShowcase() {
  const t = useT();
  const [mode, setMode] = useState("discord");
  const demoRef = useRef(null);

  // Stacked cards (below 1024px) leave the demo under the second card, so a pick brings it into view.
  const pick = (id) => {
    setMode(id);
    if (!window.matchMedia("(max-width: 1023.98px)").matches) return;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    requestAnimationFrame(() => demoRef.current?.scrollIntoView({ block: "start", behavior: smooth ? "smooth" : "auto" }));
  };

  return (
    <div>
      <div role="group" aria-label={t("Choose a demo")} data-reveal-stagger="up" className="grid gap-4 lg:grid-cols-2 lg:gap-5">
        {MODES.map((item) => {
          const on = item.id === mode;
          const discord = item.id === "discord";
          return (
            <div key={item.id} data-on={on} className="lp-mode-card relative rounded-[1.75rem] p-px">
              <div className="relative h-full rounded-[calc(1.75rem-1px)] bg-[#0a090e] p-5 sm:p-7">
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => pick(item.id)}
                  className="lp-mode-btn group flex w-full items-start gap-4 rounded-2xl text-left outline-none"
                >
                  <span
                    className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border ${
                      discord ? "border-[#5865f2]/40 bg-[#5865f2]/15 text-[#c9cdfb]" : "border-[#b66dff]/40 bg-[#b66dff]/12 text-[#e3cfff]"
                    }`}
                  >
                    <ChannelIcon kind={item.id} className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-semibold text-white/55">{t(item.label)}</span>
                    <span className="mt-1 block text-xl font-semibold leading-tight tracking-tight text-white sm:text-2xl">{t(item.title)}</span>
                  </span>
                  <span className="lp-mode-pill mt-1 hidden shrink-0 rounded-full border px-3 py-1 text-[12px] font-semibold sm:inline-flex" aria-hidden="true">
                    {t("Try it")}
                  </span>
                </button>
                <ul className="mt-6 grid gap-x-6 gap-y-2.5 border-t border-white/[0.06] pt-5 sm:grid-cols-2">
                  {item.points.map((point) => (
                    <li key={point} className="flex items-start gap-2.5 text-[14px] leading-snug text-white/70">
                      <CheckIcon className={`mt-0.5 h-4 w-4 shrink-0 ${discord ? "text-[#a5adff]" : "text-[#c99bff]"}`} />
                      {t(point)}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          );
        })}
      </div>

      <p className="mt-10 text-center text-[14px] text-white/45 sm:mt-12">{t("Two real flows. Click through them, nothing is charged.")}</p>

      <div ref={demoRef} className="relative mt-6 scroll-mt-20 sm:mt-8">
        <div className="pointer-events-none absolute inset-x-[10%] top-[10%] h-[70%] rounded-full bg-[#8b3dff]/20 blur-[120px]" aria-hidden="true" />
        <div key={mode} className="lp-pop-in relative">
          {mode === "discord" ? <DiscordDemo /> : <WebsiteDemo />}
        </div>
      </div>
    </div>
  );
}
