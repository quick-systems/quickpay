import Image from "next/image";
import Link from "next/link";

import GetStartedButton from "@/components/GetStartedButton";
import SnapDots from "@/components/home/SnapDots";
import { CURRENCIES } from "@/lib/currencies";
import { getT } from "@/lib/i18n-server";
import { paymentMethodName } from "@/lib/payment-methods";
import { intlLocale, msg } from "@/lib/i18n";
import { currencyForLocale } from "@/lib/plans";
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

/* Money: the one place the payment model is explained in full. ----------------------------------- */

const NODES = [
  { icon: "user", title: msg("Buyer"), text: msg("Pays at checkout.") },
  { icon: "stripe", title: msg("Your Stripe account"), text: msg("Direct charge. You're the seller of record."), own: true },
  { icon: "bank", title: msg("Your bank"), text: msg("Stripe pays out on its normal schedule.") },
];

function Pipe({ index, children }) {
  return (
    <div className="lp-pipe-flow relative mx-auto flex h-14 w-px items-center justify-center self-center lg:mx-0 lg:h-px lg:w-auto" aria-hidden={children ? undefined : true}>
      <div className="lp-track absolute inset-0 hidden overflow-hidden lg:block" aria-hidden="true">
        {[0, 1, 2].map((dot) => (
          <span key={dot} className="lp-traveller lp-comet absolute -top-[2px] left-0 block h-[5px] w-14 rounded-full" style={{ "--i": dot + index * 0.5 }} />
        ))}
      </div>
      {children}
    </div>
  );
}

export async function MoneyFlow({ fees = [] }) {
  const t = await getT();
  // What comes off one payment before it is paid out, and who takes it. Amounts are never invented here: Stripe's
  // fee is Stripe's own pricing, quickpay's is the plan's percentage, and the calculator in Pricing works one out.
  const deductions = [
    { label: t("Stripe processing fee"), value: t("Stripe's own pricing, on your account") },
    { label: t("quickpay platform fee"), value: t("{fees} by plan", { fees: fees.map((fee) => t.percent(fee)).join(" · ") }) },
  ];
  const [buyer, stripe, bank] = NODES;
  const side = (node) => (
    <div className="mx-auto flex w-full max-w-sm items-center gap-4 rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4 lg:mx-0 lg:w-auto lg:max-w-none lg:flex-col lg:border-0 lg:bg-transparent lg:p-0 lg:text-center">
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.07] to-white/[0.02] text-white/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
        <ChannelIcon kind={node.icon} className="h-5 w-5" />
      </span>
      <span>
        <span className="block text-[17px] font-semibold tracking-tight text-white">{t(node.title)}</span>
        <span className="mt-1 block text-[13px] leading-relaxed text-white/50">{t(node.text)}</span>
      </span>
    </div>
  );
  return (
    <section id="payouts" className="lp-money relative scroll-mt-16 overflow-hidden">
      <div className="lp-money-sky" aria-hidden="true">
        <span className="lp-money-column" />
        <span className="lp-money-pool" />
        <div className="lp-noise opacity-40" />
      </div>
      <div className="relative z-[2] mx-auto max-w-6xl px-5 py-[clamp(6rem,13vw,10rem)] sm:px-6">
        <div className="lp-reveal text-center">
          <p className="lp-eyebrow">{t("Your money")}</p>
          <h2 className="lp-display mt-7 !text-[clamp(3.6rem,10.5vw,9rem)]">
            <span className="lp-ink block pb-[0.06em]">{t("Paid to you.")}</span>
            <span className="lp-ink-violet block pb-[0.08em]">{t("Not to us.")}</span>
          </h2>
          <p className="lp-lead mx-auto mt-8 max-w-xl">{t("Every payment is created on your own Stripe account. quickpay never holds your money.")}</p>
        </div>

        {/* Narrower ends from lg to xl leave each pipe room for the fee label (about 150px in both languages). */}
        <div className="lp-reveal mt-20 grid items-center lg:mt-24 lg:grid-cols-[minmax(0,10rem)_minmax(5rem,1fr)_minmax(0,18rem)_minmax(5rem,1fr)_minmax(0,10rem)] xl:grid-cols-[minmax(0,12rem)_minmax(2.5rem,1fr)_minmax(0,21rem)_minmax(2.5rem,1fr)_minmax(0,12rem)]">
          {side(buyer)}
          <Pipe index={0}>
            {/* Phones: the label sits on the vertical wire, centred, its background hiding the line behind it. */}
            <span className="lp-fee-branch absolute left-1/2 top-1/2 z-[1] flex -translate-x-1/2 -translate-y-1/2 items-center whitespace-nowrap lg:inset-x-1 lg:left-auto lg:top-[calc(50%+0.25rem)] lg:translate-x-0 lg:translate-y-0 lg:flex-col lg:gap-0 lg:whitespace-normal">
              <span className="hidden h-10 w-px border-l border-dashed border-white/25 lg:block" aria-hidden="true" />
              {/* Stays inside its pipe: wraps rather than running into the cards next to it. */}
              <span className="flex max-w-full items-center gap-1.5 rounded-full border border-white/10 bg-[#0b0910] py-1 pl-1 pr-3 text-[11.5px] leading-snug text-white/60">
                <Image src="/logo.webp" width={18} height={18} alt="" aria-hidden="true" className="rounded-full bg-black" />
                {t("Platform fee only")}
              </span>
            </span>
          </Pipe>
          <div className="relative mx-auto w-full max-w-sm lg:max-w-none">
            <div className="pointer-events-none absolute -inset-10 rounded-[3rem] bg-[radial-gradient(closest-side,rgb(139_61_255/0.35),transparent)] blur-2xl" aria-hidden="true" />
            <div className="lp-sheen relative rounded-[1.75rem] p-px">
              <div className="relative rounded-[calc(1.75rem-1px)] bg-gradient-to-b from-[#1a1029] to-[#0b0813] px-7 py-8 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] lg:px-8 lg:py-10">
                <span className="lp-pulse-ring mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-[#b66dff] to-[#611aa8] text-white shadow-[0_14px_40px_-10px_rgba(182,109,255,0.9)]">
                  <ChannelIcon kind={stripe.icon} className="h-7 w-7" />
                </span>
                <p className="mt-5 text-2xl font-semibold tracking-tight text-white">{t(stripe.title)}</p>
                <p className="mt-2 text-[14px] leading-relaxed text-white/60">{t(stripe.text)}</p>
                <dl className="mt-6 divide-y divide-white/[0.06] border-t border-white/[0.08] text-left text-[12.5px]">
                  {deductions.map((row) => (
                    <div key={row.label} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2.5 last:pb-0">
                      <dt className="text-white/80">{row.label}</dt>
                      <dd className="text-white/50">{row.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>
          </div>
          <Pipe index={1} />
          {side(bank)}
        </div>

        <div className="lp-reveal mt-20 flex flex-wrap items-center justify-center gap-3 lg:mt-24">
          <Link href="#fees" className="lp-btn lp-btn-ghost lp-btn-sm">
            {t("Work out one sale")} <ArrowIcon />
          </Link>
          <Link href="/docs#payouts" className="lp-btn lp-btn-ghost lp-btn-sm">
            {t("How payouts work")} <ArrowIcon />
          </Link>
        </div>
      </div>
    </section>
  );
}

/* First sale: a filmstrip of five frames. ---------------------------------------------------------- */

const STEPS = [
  { title: msg("Sign in with Discord") },
  { title: msg("Connect Stripe") },
  { title: msg("Add a product") },
  { title: msg("Share the checkout") },
  { title: msg("Paid and delivered") },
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
          {t.number(9.99, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} <span className="text-white/40">USD</span>
        </p>
        <p className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-white/50">@VIP</p>
      </div>
    );
  }
  if (index === 3) {
    return (
      <div className="flex flex-col gap-1.5 font-mono text-[11px]">
        <span className="rounded-lg bg-[#5865f2]/20 px-2.5 py-1.5 text-[#c9cdfb]">/buy</span>
        <span className="rounded-lg bg-[#b66dff]/15 px-2.5 py-1.5 leading-relaxed text-[#e3cfff]">&lt;quickpay-checkout-button&gt;</span>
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
        <ol id="first-sale-steps" className="-mx-5 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-2 [scrollbar-width:none] sm:-mx-6 sm:px-6 lg:mx-0 lg:grid lg:grid-cols-5 lg:gap-5 lg:overflow-visible lg:px-0 lg:pb-0">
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
        <SnapDots id="first-sale-steps" count={STEPS.length} className="mt-3 lg:hidden" />
      </div>
      <div className="mt-10 flex flex-col items-center justify-center gap-3 sm:mt-14 sm:flex-row">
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
  const currency = currencyForLocale(intlLocale(t.lang));
  const rows = [
    [t("Monthly fee"), t.money(0, currency)],
    [t("Platform fee"), t("{percent} per sale", { percent: t.percent(feePercent) })],
    [t("Payments go to"), t("Your Stripe account")],
  ];
  const recap = [t("Discord, websites and product pages"), t("Paid into your Stripe account"), t("Delivered automatically")];
  return (
    <section className="lp-final relative overflow-hidden border-t border-white/[0.06]">
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <span className="lp-horizon lp-final-horizon" />
        <div className="lp-grid opacity-70" />
      </div>
      <div className="relative mx-auto grid max-w-6xl items-center gap-14 px-5 pb-[clamp(6rem,11vw,9rem)] pt-[clamp(6rem,12vw,9.5rem)] sm:px-6 lg:grid-cols-[1.15fr_0.85fr] lg:gap-20">
        <div className="lp-reveal text-center lg:text-left">
          <h2 className="lp-h1 lp-ink">{t("Your next sale starts here.")}</h2>
          <ul className="mt-8 flex flex-col items-center gap-3 text-[15px] text-white/70 sm:flex-row sm:flex-wrap sm:justify-center sm:gap-x-6 lg:justify-start">
            {recap.map((line) => (
              <li key={line} className="flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#b66dff]/15 text-[#d9c2ff]">
                  <CheckIcon className="h-3 w-3" />
                </span>
                {line}
              </li>
            ))}
          </ul>
          <div className="mt-10 flex flex-col items-center gap-3 sm:flex-row sm:justify-center lg:justify-start">
            <GetStartedButton className="w-full sm:w-auto" />
            <Link href="/docs" className="lp-btn lp-btn-ghost lp-btn-lg w-full sm:w-auto">
              {t("Read the documentation")}
            </Link>
          </div>
        </div>

        <div className="lp-reveal-scale relative mx-auto w-full max-w-[25rem]">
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
