import Image from "next/image";
import Link from "next/link";

import GetStartedButton from "@/components/GetStartedButton";
import { getT } from "@/lib/i18n-server";
import { intlLocale, msg } from "@/lib/i18n";
import { currencyForLocale } from "@/lib/plans";
import { ArrowIcon, ChannelIcon, CheckIcon } from "@/components/home/ui";

export function SectionHeading({ eyebrow, title, lead, align = "center", tone = "dark", className = "" }) {
  const centered = align === "center";
  const light = tone === "light";
  return (
    <div className={`lp-reveal ${centered ? "mx-auto max-w-4xl text-center" : "max-w-3xl"} ${className}`}>
      {eyebrow && <p className={`lp-eyebrow ${light ? "!text-[#6d22c4] before:!bg-[#6d22c4]" : ""}`}>{eyebrow}</p>}
      <h2 className={`lp-h2 mt-5 ${light ? "lp-ink-dark" : "lp-ink"}`}>{title}</h2>
      {lead && <p className={`lp-lead mt-5 ${light ? "!text-[#5b5368]" : ""} ${centered ? "mx-auto max-w-2xl" : "max-w-2xl"}`}>{lead}</p>}
    </div>
  );
}

/* Use cases: who sells with quickpay, each with a page of its own. -------------------------------------- */

// What each place to sell does on its own. Payments, delivery and the shared extras are told once, further down.
const USE_CASES = [
  {
    kind: "discord",
    label: msg("Discord servers"),
    title: msg("A shop inside your server."),
    points: [msg("Members shop with /buy"), msg("Timed or permanent roles"), msg("Unique codes and stock limits")],
    href: "/discord-shop",
    link: msg("Sell in your Discord server"),
  },
  {
    kind: "website",
    label: msg("Websites"),
    title: msg("One tag. Checkout on your page."),
    points: [msg("WordPress, Wix, Webflow or plain HTML"), msg("Buyers pay without leaving your page"), msg("Styled to match your brand")],
    href: "/website-checkout",
    link: msg("Add checkout to your website"),
  },
  {
    kind: "page",
    label: msg("Digital products"),
    title: msg("A page for every product."),
    points: [msg("No website needed"), msg("A link and a QR code to share"), msg("A webhook for your own delivery")],
    href: "/sell-digital-products",
    link: msg("Sell digital products"),
    extra: { href: "/sell-digital-products#how-it-works", label: msg("Share a payment link") },
  },
];

const USE_CASE_TONE = {
  discord: { icon: "border-[#5865f2]/40 bg-[#5865f2]/15 text-[#c9cdfb]", check: "text-[#a5adff]" },
  website: { icon: "border-[#b66dff]/40 bg-[#b66dff]/12 text-[#e3cfff]", check: "text-[#c99bff]" },
  page: { icon: "border-[#e879f9]/35 bg-[#e879f9]/10 text-[#f5d0fe]", check: "text-[#f0abfc]" },
};

export async function UseCases() {
  const t = await getT();
  return (
    <section id="use-cases" data-band className="lp-section lp-band scroll-mt-16">
      <div className="relative mx-auto max-w-6xl px-5 sm:px-6">
        <SectionHeading
          eyebrow={t("Use cases")}
          title={t("For Discord servers, creators and websites.")}
          lead={t("Start with one place to sell and add the others when you need them. One dashboard runs them all.")}
        />
        <ul data-reveal-stagger="up" className="mt-14 grid gap-4 lg:grid-cols-3 lg:gap-5">
          {USE_CASES.map((item) => {
            const tone = USE_CASE_TONE[item.kind];
            return (
              <li key={item.kind} className="lp-panel lp-lift flex flex-col p-6 sm:p-7">
                <span className={`flex h-12 w-12 items-center justify-center rounded-2xl border ${tone.icon}`}>
                  <ChannelIcon kind={item.kind} className="h-5 w-5" />
                </span>
                <h3 className="mt-5 text-[13px] font-semibold text-white/55">{t(item.label)}</h3>
                <p className="mt-1 text-xl font-semibold leading-tight tracking-tight text-white sm:text-2xl">{t(item.title)}</p>
                <ul className="mt-6 flex flex-1 flex-col gap-2.5 border-t border-white/[0.06] pt-5">
                  {item.points.map((point) => (
                    <li key={point} className="flex items-start gap-2.5 text-[14px] leading-snug text-white/70">
                      <CheckIcon className={`mt-0.5 h-4 w-4 shrink-0 ${tone.check}`} />
                      {t(point)}
                    </li>
                  ))}
                </ul>
                <div className="mt-6 flex flex-col items-start gap-2.5">
                  <Link href={item.href} className="lp-link text-[14px]">
                    {t(item.link)} <ArrowIcon />
                  </Link>
                  {item.extra && (
                    <Link href={item.extra.href} className="lp-link text-[14px]">
                      {t(item.extra.label)} <ArrowIcon />
                    </Link>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

/* Final call to action: the last checkout on the page is the one for quickpay itself. -------------- */

export async function FinalCta({ feePercent }) {
  const t = await getT();
  const currency = currencyForLocale(intlLocale(t.lang));
  const rows = [
    [t("Monthly fee"), t.money(0, currency)],
    [t("Platform fee"), t("{percent} per sale", { percent: t.percent(feePercent) })],
    [t("Payments go to"), t("Your Stripe account")],
  ];
  const recap = [t("Discord, websites and product pages"), t("Paid into your Stripe account"), t("Delivered automatically")];
  // A first step per product, straight into the guide for it.
  const paths = [
    { kind: "discord", href: "/docs#add-bot", label: t("Set up the Discord bot") },
    { kind: "website", href: "/docs#add-website", label: t("Add checkout to your website") },
  ];
  return (
    <section data-band className="lp-final lp-band relative overflow-hidden">
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <span className="lp-horizon lp-final-horizon" />
        <div className="lp-grid opacity-70" />
        <div className="lp-glow lp-breathe left-1/2 top-[38%] h-80 w-[46rem] -translate-x-1/2 bg-[#8b3dff]/25" />
      </div>
      <div className="relative mx-auto grid max-w-6xl items-center gap-14 px-5 pb-[clamp(6rem,11vw,9rem)] pt-[clamp(6rem,12vw,9.5rem)] sm:px-6 lg:grid-cols-[1.15fr_0.85fr] lg:gap-20">
        <div className="text-center lg:text-left">
          <h2 data-reveal="up" className="lp-h1 lp-ink">{t("Your next sale starts here.")}</h2>
          <ul data-reveal-stagger="up" className="mt-8 flex flex-col items-center gap-3 text-[15px] text-white/70 sm:flex-row sm:flex-wrap sm:justify-center sm:gap-x-6 lg:justify-start">
            {recap.map((line) => (
              <li key={line} className="flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#b66dff]/15 text-[#d9c2ff]">
                  <CheckIcon className="h-3 w-3" />
                </span>
                {line}
              </li>
            ))}
          </ul>
          <div data-reveal="up" className="mt-10 flex flex-col items-center gap-3 sm:flex-row sm:justify-center lg:justify-start">
            <GetStartedButton className="w-full sm:w-auto" />
            <Link href="/docs" className="lp-btn lp-btn-ghost lp-btn-lg w-full sm:w-auto">
              {t("Read the documentation")}
            </Link>
          </div>
          <div data-reveal-stagger="up" className="mt-6 flex flex-col items-center gap-x-6 gap-y-3 sm:flex-row sm:justify-center lg:justify-start">
            {paths.map((path) => (
              <Link key={path.kind} href={path.href} className="lp-link text-[14px]">
                <ChannelIcon kind={path.kind} className="h-4 w-4" />
                {path.label}
                <ArrowIcon />
              </Link>
            ))}
          </div>
        </div>

        <div data-reveal="rise" className="relative mx-auto w-full max-w-[25rem]">
          <div className="pointer-events-none absolute -inset-12 rounded-[3rem] bg-[radial-gradient(closest-side,rgb(139_61_255/0.4),transparent)] blur-2xl" aria-hidden="true" />
          <div className="lp-sheen relative rounded-[1.6rem] p-px">
            <div className="relative overflow-hidden rounded-[calc(1.6rem-1px)] bg-gradient-to-b from-[#140d1f] to-[#09070d]">
              <div className="flex items-center justify-between border-b border-white/[0.07] px-6 py-4">
                <span className="flex items-center gap-2.5">
                  <Image src="/logo.webp" width={28} height={28} alt="" aria-hidden="true" className="rounded-lg bg-black" />
                  <span className="font-mono text-[13px] font-bold tracking-[0.18em] text-white">
                    quick<span className="text-[#b66dff]">pay</span>
                  </span>
                </span>
                <span className="rounded-full border border-[#b66dff]/40 bg-[#b66dff]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#e3cfff]">{t("Free plan")}</span>
              </div>
              <div className="px-6 pb-6 pt-5">
                <p className="text-6xl font-semibold tabular-nums tracking-[-0.05em] text-white">{t.money(0, currency)}</p>
                <p className="mt-1 text-[13px] text-white/45">{t("No monthly fee")}</p>
                <dl className="mt-6 divide-y divide-white/[0.07] border-y border-white/[0.07] text-[13px]">
                  {rows.map(([label, value]) => (
                    <div key={label} className="flex justify-between gap-4 py-3">
                      <dt className="text-white/50">{label}</dt>
                      <dd className="text-right font-medium text-white">{value}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-4 text-center text-[11px] text-white/40">{t("Sign in with Discord. Upgrade or cancel any time.")}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
