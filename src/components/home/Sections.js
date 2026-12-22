import Image from "next/image";
import Link from "next/link";

import GetStartedButton from "@/components/GetStartedButton";
import { CURRENCIES } from "@/lib/currencies";
import { getT } from "@/lib/i18n-server";
import { paymentMethodName } from "@/lib/payment-methods";
import { intlLocale } from "@/lib/i18n";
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

/* Currencies and payment methods, as two slow bands of type. ------------------------------------- */

// The order the dashboard lists them in. Which ones a buyer sees comes from the seller's own Stripe settings.
const METHOD_TYPES = ["card", "apple_pay", "google_pay", "link", "blik", "p24", "ideal", "bancontact", "eps", "klarna", "revolut_pay"];
const PLAN_CODES = new Set(["PLN", "EUR", "USD"]);

export async function MethodsBand() {
  const t = await getT();
  const methods = METHOD_TYPES.map((type) => (type === "card" ? t("Cards") : paymentMethodName(type)));
  const codes = CURRENCIES.map((currency) => currency.code);
  return (
    <div className="mt-24 sm:mt-32">
      <p className="lp-reveal mx-auto max-w-2xl px-5 text-center text-[15px] text-white/50">
        <span className="font-semibold text-white">{t.n(codes.length, "{count} currency", "{count} currencies")}</span> ·{" "}
        {t("Payment methods come from your own Stripe settings.")}
      </p>
      <div className="lp-marquee mt-10">
        <div className="lp-marquee-track" style={{ "--dur": "70s" }}>
          {[0, 1].map((copy) => (
            <p key={copy} aria-hidden={copy === 1 ? "true" : undefined} className="flex shrink-0 items-center gap-10 pr-10 sm:gap-16 sm:pr-16">
              {codes.map((code) => (
                <span
                  key={code}
                  className={`text-6xl font-semibold tracking-[-0.05em] sm:text-8xl ${PLAN_CODES.has(code) ? "lp-ink-violet" : "text-transparent [-webkit-text-stroke:1px_rgba(255,255,255,0.22)]"}`}
                >
                  {code}
                </span>
              ))}
            </p>
          ))}
        </div>
      </div>
      <div className="lp-marquee mt-6">
        <div className="lp-marquee-track" data-reverse="true" style={{ "--dur": "55s" }}>
          {[0, 1].map((copy) => (
            <p key={copy} aria-hidden={copy === 1 ? "true" : undefined} className="flex shrink-0 items-center gap-3 pr-3">
              {methods.map((name) => (
                <span key={name} className="whitespace-nowrap rounded-full border border-white/10 bg-white/[0.03] px-4 py-2 text-[14px] font-medium text-white/70">
                  {name}
                </span>
              ))}
            </p>
          ))}
        </div>
      </div>
    </div>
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
