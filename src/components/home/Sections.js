import Image from "next/image";
import Link from "next/link";

import GetStartedButton from "@/components/GetStartedButton";
import { CURRENCIES } from "@/lib/currencies";
import { getT } from "@/lib/i18n-server";
import { paymentMethodName } from "@/lib/payment-methods";
import { msg } from "@/lib/i18n";
import { ArrowIcon, ChannelIcon, CheckIcon, LockIcon, StatusPill } from "@/components/home/ui";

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

/* Money: a light sheet that opens up as it scrolls in. --------------------------------------------- */

const NODES = [
  { icon: "user", title: msg("Buyer"), text: msg("Pays at checkout") },
  { icon: "stripe", title: msg("Your Stripe account"), text: msg("A direct charge. You are the seller of record."), own: true },
  { icon: "bank", title: msg("Your bank"), text: msg("Stripe pays out on its normal schedule.") },
];

function Pipe({ index }) {
  return (
    <div className="lp-track relative mx-2 hidden h-[3px] flex-1 overflow-hidden rounded-full bg-[#e4dff0] md:block" aria-hidden="true">
      <div className="lp-draw-x absolute inset-0 rounded-full bg-gradient-to-r from-[#8b3dff] to-[#b66dff]" />
      {[0, 1, 2].map((dot) => (
        <span
          key={dot}
          className="lp-traveller absolute -top-[3px] left-0 block h-[9px] w-12 rounded-full bg-gradient-to-r from-transparent via-white to-white shadow-[0_0_12px_rgba(255,255,255,0.9)]"
          style={{ "--i": dot + index * 0.5 }}
        />
      ))}
    </div>
  );
}

export async function MoneyFlow() {
  const t = await getT();
  return (
    <section id="payouts" className="lp-sheet relative scroll-mt-16 bg-[#f5f3f9] text-[#0b0712]">
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute left-1/2 top-[-20%] h-[36rem] w-[60rem] -translate-x-1/2 rounded-full bg-[#c4a1ff]/35 blur-[120px]" />
      </div>
      <div className="relative mx-auto max-w-6xl px-5 py-[clamp(6rem,13vw,10.5rem)] sm:px-6">
        <div className="lp-reveal text-center">
          <p className="lp-eyebrow !text-[#6d22c4] before:!bg-[#6d22c4]">{t("Your money")}</p>
          <h2 className="lp-display lp-ink-dark mt-6 !text-[clamp(3.4rem,10vw,8.5rem)]">
            {t("Paid to you.")}
            <br />
            <span className="text-[#6d22c4] [-webkit-text-fill-color:#6d22c4]">{t("Not to us.")}</span>
          </h2>
          <p className="mx-auto mt-8 max-w-xl text-lg leading-relaxed text-[#5b5368]">
            {t("Every payment is created on your own Stripe account. quickpay never holds your money.")}
          </p>
        </div>

        <div className="lp-reveal relative mt-20 sm:mt-24">
          <div className="mx-auto mb-10 flex w-fit flex-col items-center md:absolute md:left-[18%] md:top-[-4.5rem] md:mb-0 md:w-[30%]">
            <span className="flex items-center gap-2 rounded-full border border-[#ddd5ec] bg-white px-3.5 py-1.5 text-[13px] font-semibold shadow-[0_10px_30px_-12px_rgba(60,20,120,0.35)]">
              <Image src="/logo.webp" width={18} height={18} alt="" aria-hidden="true" className="rounded-full bg-black" /> quickpay
            </span>
            <span className="mt-1.5 text-center text-[12px] text-[#5b5368]">{t("Runs the checkout, takes only its platform fee")}</span>
            <span className="mt-2 hidden h-8 border-l border-dashed border-[#b9a6dc] md:block" aria-hidden="true" />
          </div>

          <ol className="flex flex-col items-stretch gap-4 md:flex-row md:items-center md:gap-0">
            {NODES.map((node, index) => (
              <li key={node.title} className="contents">
                {index > 0 && <Pipe index={index} />}
                <div className={`flex items-center gap-4 rounded-3xl border p-5 md:w-[15.5rem] md:flex-col md:p-7 md:text-center ${node.own ? "border-[#8b3dff]/40 bg-white shadow-[0_30px_70px_-30px_rgba(109,34,196,0.55)]" : "border-[#e4dff0] bg-white/70"}`}>
                  <span className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl ${node.own ? "lp-pulse-ring bg-[#6d22c4] text-white" : "bg-[#efeaf7] text-[#3b2a55]"}`}>
                    <ChannelIcon kind={node.icon} className="h-6 w-6" />
                  </span>
                  <span>
                    <span className="block text-[17px] font-semibold tracking-tight">{t(node.title)}</span>
                    <span className="mt-1 block text-[13px] leading-relaxed text-[#5b5368]">{t(node.text)}</span>
                  </span>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <dl className="lp-reveal mt-20 grid gap-10 border-t border-[#e4dff0] pt-12 sm:grid-cols-3">
          {[
            { value: "0", label: t("Seller money held by quickpay") },
            { value: "1", label: t("Stripe account for Discord, websites and product pages") },
            { value: t("Yours"), label: t("Customers, payouts and the Stripe dashboard") },
          ].map((fact) => (
            <div key={fact.label} className="flex flex-col-reverse justify-end gap-2">
              <dt className="max-w-[16rem] text-[14px] leading-relaxed text-[#5b5368]">{fact.label}</dt>
              <dd className="text-5xl font-semibold tracking-[-0.05em] text-[#0b0712] sm:text-6xl">{fact.value}</dd>
            </div>
          ))}
        </dl>
        <Link href="/docs#payouts" className="lp-reveal mt-12 inline-flex items-center gap-1.5 rounded text-sm font-semibold text-[#6d22c4] outline-none hover:text-[#0b0712] focus-visible:ring-2 focus-visible:ring-[#6d22c4]">
          {t("How payouts work")} <ArrowIcon />
        </Link>
      </div>
    </section>
  );
}

/* First sale: a filmstrip of five frames. ---------------------------------------------------------- */

const STEPS = [
  { title: msg("Sign in with Discord") },
  { title: msg("Connect Stripe") },
  { title: msg("Add a product") },
  { title: msg("Share it") },
  { title: msg("Get paid") },
];

function StepVisual({ index, t }) {
  if (index === 0) {
    return (
      <span className="flex items-center justify-center gap-2 rounded-xl bg-[#5865f2] px-4 py-3 text-[13px] font-semibold text-white shadow-[0_14px_30px_-12px_rgba(88,101,242,0.8)]">
        <ChannelIcon kind="discord" className="h-4 w-4" /> {t("Sign in with Discord")}
      </span>
    );
  }
  if (index === 1) {
    return (
      <div className="flex flex-col items-center gap-2.5">
        <span className="w-full rounded-xl bg-[#635bff] px-4 py-3 text-center text-[13px] font-semibold text-white">{t("Connect Stripe")}</span>
        <StatusPill tone="green">
          <CheckIcon className="h-3 w-3" /> {t("Charges enabled")}
        </StatusPill>
      </div>
    );
  }
  if (index === 2) {
    return (
      <div className="space-y-1.5 text-[12px]">
        <p className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-white/85">{t("VIP rank")}</p>
        <p className="flex justify-between rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-white/85">
          {t.lang === "pl" ? "9,99" : "9.99"} <span className="text-white/40">USD</span>
        </p>
        <p className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-white/50">@VIP</p>
      </div>
    );
  }
  if (index === 3) {
    return (
      <div className="flex flex-col gap-1.5 font-mono text-[11px]">
        <span className="rounded-lg bg-[#5865f2]/20 px-2.5 py-1.5 text-[#c9cdfb]">/buy</span>
        <span className="truncate rounded-lg bg-[#b66dff]/15 px-2.5 py-1.5 text-[#e3cfff]">&lt;quickpay-checkout-button&gt;</span>
        <span className="rounded-lg bg-white/[0.06] px-2.5 py-1.5 text-white/70">/p/vip-rank</span>
      </div>
    );
  }
  return (
    <div className="text-center">
      <p className="text-3xl font-semibold tabular-nums tracking-tight text-[#5ef0c6]">+{t.money(9.99, "USD")}</p>
      <p className="mt-2 flex items-center justify-center gap-1.5 text-[12px] text-white/60">
        <CheckIcon className="h-3.5 w-3.5 text-[#5ef0c6]" /> {t("Role granted")}
      </p>
    </div>
  );
}

export async function FirstSale() {
  const t = await getT();
  return (
    <div className="mt-16 sm:mt-20">
      <div className="relative">
        <div className="pointer-events-none absolute inset-x-[10%] top-[2.1rem] hidden h-px bg-white/10 lg:block" aria-hidden="true">
          <div className="lp-draw-x h-full w-full bg-gradient-to-r from-[#611aa8] via-[#b66dff] to-[#5ef0c6]" />
        </div>
        <ol className="-mx-5 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-4 [scrollbar-width:none] sm:-mx-6 sm:px-6 lg:mx-0 lg:grid lg:grid-cols-5 lg:gap-5 lg:overflow-visible lg:px-0 lg:pb-0">
          {STEPS.map((step, index) => (
            <li key={step.title} className="lp-reveal relative flex w-[72%] shrink-0 snap-center flex-col items-center text-center sm:w-[44%] lg:w-auto" style={{ animationRangeStart: `entry ${index * 6}%` }}>
              <span className={`relative z-10 flex h-[4.2rem] w-[4.2rem] items-center justify-center rounded-full border font-mono text-lg font-semibold ${index === STEPS.length - 1 ? "border-[#5ef0c6]/50 bg-[#06140f] text-[#5ef0c6]" : "border-[#b66dff]/40 bg-[#0d0916] text-[#e3cfff]"}`}>
                {String(index + 1).padStart(2, "0")}
              </span>
              <div className="lp-lift mt-6 flex h-[11.5rem] w-full items-center justify-center rounded-[1.4rem] border border-white/[0.08] bg-gradient-to-b from-white/[0.05] to-white/[0.01] p-5">
                <div className="w-full">
                  <StepVisual index={index} t={t} />
                </div>
              </div>
              <h3 className="mt-5 text-[17px] font-semibold tracking-tight text-white">{t(step.title)}</h3>
            </li>
          ))}
        </ol>
      </div>
      <div className="mt-14 flex flex-col items-center justify-center gap-3 sm:flex-row">
        <GetStartedButton />
        <Link href="/docs#connect-stripe" className="lp-btn lp-btn-ghost lp-btn-lg">
          {t("Read the setup guide")}
        </Link>
      </div>
    </div>
  );
}

/* Final call to action: the last checkout on the page is the one for quickpay itself. -------------- */

export async function FinalCta({ feePercent }) {
  const t = await getT();
  const currency = t.lang === "pl" ? "PLN" : "USD";
  const rows = [
    [t("Monthly fee"), t.money(0, currency)],
    [t("Platform fee"), t("{percent} per sale", { percent: t.percent(feePercent) })],
    [t("Payments go to"), t("Your Stripe account")],
  ];
  return (
    <section className="relative overflow-hidden pb-28 pt-[clamp(6rem,13vw,10rem)]">
      <div className="lp-aurora" aria-hidden="true">
        <span className="left-[10%] top-[30%] h-[28rem] w-[28rem] bg-[#8b3dff]/40" />
        <span className="right-[8%] top-[20%] h-[24rem] w-[24rem] bg-[#e879f9]/20" />
        <span className="bottom-[0%] left-[35%] h-[22rem] w-[30rem] bg-[#6d6cff]/25" />
      </div>
      <div className="lp-grid" aria-hidden="true" />
      <div className="relative mx-auto max-w-6xl px-5 text-center sm:px-6">
        <h2 className="lp-h1 lp-ink lp-reveal mx-auto max-w-4xl">{t("Your next sale starts here.")}</h2>

        <div className="lp-reveal-scale relative mx-auto mt-14 max-w-[26rem] text-left">
          <div className="pointer-events-none absolute -inset-8 rounded-[3rem] bg-[#8b3dff]/35 blur-3xl" aria-hidden="true" />
          <div className="relative overflow-hidden rounded-[1.6rem] border border-[#3a2d4d] bg-[#0d0a12] shadow-[0_50px_120px_-30px_rgba(0,0,0,0.95)]">
            <div className="flex items-center justify-between border-b border-[#2a2233] px-6 py-4">
              <span className="flex items-center gap-2.5">
                <Image src="/logo.webp" width={28} height={28} alt="" aria-hidden="true" className="rounded-lg bg-black" />
                <span className="font-mono text-[13px] font-bold tracking-[0.18em] text-white">
                  quick<span className="text-[#b66dff]">pay</span>
                </span>
              </span>
              <span className="flex items-center gap-1.5 text-[11px] text-[#a59bb3]">
                <LockIcon className="h-3 w-3" /> {t("Free plan")}
              </span>
            </div>
            <div className="px-6 py-5">
              <p className="text-[13px] text-[#a59bb3]">{t("Your shop on quickpay")}</p>
              <p className="mt-1 text-5xl font-semibold tabular-nums tracking-[-0.04em] text-white">{t.money(0, currency)}</p>
              <dl className="mt-5 divide-y divide-[#2a2233] border-y border-[#2a2233] text-[13px]">
                {rows.map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-4 py-2.5">
                    <dt className="text-[#a59bb3]">{label}</dt>
                    <dd className="text-right font-medium text-white">{value}</dd>
                  </div>
                ))}
              </dl>
              <GetStartedButton className="mt-6 w-full" />
              <p className="mt-3 text-center text-[11px] text-[#a59bb3]">{t("Sign in with Discord. Upgrade or cancel any time.")}</p>
            </div>
          </div>
        </div>

        <Link href="/docs" className="lp-link lp-reveal mt-12 text-sm">
          {t("Read the documentation")} <ArrowIcon />
        </Link>
      </div>
    </section>
  );
}
