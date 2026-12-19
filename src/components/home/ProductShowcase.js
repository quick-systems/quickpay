"use client";

import { useState } from "react";

import { useT } from "@/components/i18n/I18nProvider";
import { msg } from "@/lib/i18n";
import DiscordDemo from "@/components/home/DiscordDemo";
import WebsiteDemo from "@/components/home/WebsiteDemo";
import Segmented from "@/components/home/Segmented";
import { ChannelIcon, CheckIcon } from "@/components/home/ui";

const MODES = [
  {
    id: "discord",
    label: msg("In Discord"),
    title: msg("A shop inside your server."),
    points: [msg("Timed or permanent roles"), msg("Unique codes and stock limits"), msg("Receipts and invoices"), msg("Your server's language")],
  },
  {
    id: "website",
    label: msg("On your website"),
    title: msg("One tag. Checkout on your page."),
    points: [msg("WordPress, Wix, Webflow or plain HTML"), msg("Discount and referral codes"), msg("Styled to match your brand"), msg("Signed webhooks")],
  },
];

export default function ProductShowcase() {
  const t = useT();
  const [mode, setMode] = useState("discord");
  const current = MODES.find((item) => item.id === mode);

  return (
    <div>
      <div className="flex justify-center">
        <Segmented
          label={t("Choose a demo")}
          value={mode}
          onChange={setMode}
          items={MODES.map((item) => ({
            id: item.id,
            label: t(item.label),
            icon: <ChannelIcon kind={item.id} className="h-4 w-4" />,
          }))}
        />
      </div>

      <p key={`title-${mode}`} className="lp-pop-in mt-8 text-center text-xl font-semibold tracking-tight text-white sm:text-2xl">
        {t(current.title)}
      </p>

      <div className="relative mt-10">
        <div className="pointer-events-none absolute inset-x-[10%] top-[10%] h-[70%] rounded-full bg-[#8b3dff]/20 blur-[120px]" aria-hidden="true" />
        <div key={mode} className="lp-pop-in relative">
          {mode === "discord" ? <DiscordDemo /> : <WebsiteDemo />}
        </div>
      </div>

      {/* Phones: an even two-column grid rather than pills of every width stacked down the screen. */}
      <ul key={`points-${mode}`} className="mx-auto mt-10 grid max-w-md grid-cols-2 gap-2 sm:mt-20 sm:flex sm:max-w-none sm:flex-wrap sm:justify-center">
        {current.points.map((point, index) => (
          <li
            key={point}
            className="lp-pop-in flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-[13px] font-medium leading-snug text-white/70 sm:rounded-full sm:px-3.5 sm:py-2"
            style={{ animationDelay: `${index * 60}ms` }}
          >
            <CheckIcon className="h-3.5 w-3.5 shrink-0 text-[#c99bff]" />
            {t(point)}
          </li>
        ))}
      </ul>
    </div>
  );
}
